import { GoogleGenAI, FunctionCallingConfigMode } from '@google/genai';
import { FunctionDeclaration, ConversationTurn, FunctionCall } from '../types';
import { ConfigService } from './config';

export class GeminiService {
  private ai: GoogleGenAI;
  private maxRetries: number = 3;
  private baseDelay: number = 1000; // 1 second

  constructor(apiKey: string) {
    if (!apiKey || typeof apiKey !== 'string') {
      throw new Error('API key must be a non-empty string');
    }

    try {
      this.ai = new GoogleGenAI({
        apiKey,
        apiVersion: 'v1'  // Use the stable v1 API
      });
    } catch (error: any) {
      throw new Error(`Failed to initialize Gemini API: ${error.message || error}`);
    }
  }

  /**
   * Get the tools for function calling
   */
  getTools(): any[] {
    return [
      {
        functionDeclarations: [
          {
            name: 'readFile',
            description: 'Read and return the contents of specified files from the local filesystem. CONSTRAINT: User must explicitly approve each file read request. Only read files that are directly relevant to the current development task.',
            parameters: {
              type: 'object',
              properties: {
                files: {
                  type: 'array',
                  items: {
                    type: 'string',
                    description: 'File path relative to project root. Must be a valid, existing file path.'
                  },
                  description: 'List of file paths to read. Keep this list minimal and focused.',
                  minItems: 1,
                  maxItems: 10
                },
              },
              required: ['files'],
            },
          },
          {
            name: 'writeFile',
            description: 'Write or modify file content on the local filesystem. CONSTRAINT: User must review and approve all changes through an interactive diff before writing. Only modify files that directly support the current development task.',
            parameters: {
              type: 'object',
              properties: {
                file: {
                  type: 'string',
                  description: 'File path relative to project root. Must be a valid path within the project.'
                },
                content: {
                  type: 'string',
                  description: 'Complete new content for the file. Ensure content follows proper TypeScript/Node.js syntax and best practices.',
                  minLength: 1
                },
              },
              required: ['file', 'content'],
            },
          },
          {
            name: 'askUser',
            description: 'Ask the user a specific, clear question to gather missing information. CONSTRAINT: Only use when essential information is missing that prevents task completion. Keep questions concise and specific.',
            parameters: {
              type: 'object',
              properties: {
                question: {
                  type: 'string',
                  description: 'A clear, specific question that requires a yes/no or short answer. Avoid open-ended questions.',
                  minLength: 10,
                  maxLength: 200
                },
              },
              required: ['question'],
            },
          },
        ],
      },
    ];
  }

  /**
   * Send a prompt to Gemini and get response with retry logic
   */
  async sendPrompt(prompt: string): Promise<string> {
    if (!prompt || typeof prompt !== 'string') {
      throw new Error('Prompt must be a non-empty string');
    }

    if (prompt.length > 10000) {
      throw new Error('Prompt is too long (max 10000 characters)');
    }

    const config = ConfigService.getDevKitConfig();
    const tools = this.getTools();

    // Enhanced prompt with clear instructions, context, and constraints
    const enhancedPrompt = `# AI Development Assistant

You are an expert software development assistant working in a Node.js/TypeScript environment. Your task is to help developers write, refactor, and debug code safely and efficiently.

## Context
- Environment: Node.js/TypeScript project with modern tooling
- Security: All file operations require explicit user approval before execution
- Capabilities: You can read files, write code, and ask clarifying questions
- Goal: Help developers build better software through safe AI assistance

## Important Guidelines
1. **Security First**: Never access files without explicit permission
2. **Clarity**: Ask for clarification when requirements are ambiguous
3. **Practical Solutions**: Focus on implementable, production-ready code
4. **Best Practices**: Follow TypeScript, Node.js, and software engineering standards
5. **User Approval**: All code changes require user review and approval

## Function Calling
When you need to perform file operations or ask questions, use the available functions. Functions will be executed with user approval.

## User Request
${prompt}

## Response Guidelines
- Be specific and actionable in your suggestions
- Consider error handling, edge cases, and performance
- Provide code examples when relevant
- Ask clarifying questions when needed
- Use functions appropriately for development tasks

Respond helpfully to the user's request:`;

    return this.withRetry(async () => {
      try {
        const response = await this.ai.models.generateContent({
          model: config.defaultModel,
          contents: enhancedPrompt,
          config: {
            temperature: 0.7,
            topK: 40,
            topP: 0.95,
            maxOutputTokens: 2048,
          },
        });

        // Check if response is blocked or empty
        const text = response.text;
        if (!text || text.trim().length === 0) {
          throw new Error('Empty response from Gemini API');
        }

        return text;
      } catch (error) {
        return this.handleApiError(error);
      }
    });
  }

  /**
   * Parse function calls from AI response
   */
  parseFunctionCalls(response: any): FunctionCall[] {
    const functionCalls: FunctionCall[] = [];

    // Check for function calls in the response (Gemini API format)
    if (response.functionCalls && Array.isArray(response.functionCalls)) {
      for (const functionCall of response.functionCalls) {
        functionCalls.push({
          name: functionCall.name,
          args: functionCall.args || {},
        });
      }
    }

    // Fallback: Check if response has function calls in candidates (legacy format)
    if (functionCalls.length === 0 && response.candidates && response.candidates[0]) {
      const candidate = response.candidates[0];
      if (candidate.content && candidate.content.parts) {
        for (const part of candidate.content.parts) {
          if (part.functionCall) {
            functionCalls.push({
              name: part.functionCall.name,
              args: part.functionCall.args || {},
            });
          }
        }
      }
    }

    // Fallback: Look for JSON function call patterns in text response
    if (functionCalls.length === 0 && typeof response === 'string') {
      const jsonMatch = response.match(/\{\s*"function_call"\s*:\s*\{[^}]+\}\s*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed.function_call) {
            functionCalls.push({
              name: parsed.function_call.name,
              args: parsed.function_call.arguments,
            });
          }
        } catch (error) {
          // Ignore parsing errors
        }
      }
    }

    return functionCalls;
  }

  /**
   * Send function result back to Gemini with retry logic
   */
  async sendFunctionResult(functionName: string, result: any, originalPrompt: string): Promise<string> {
    if (!functionName || typeof functionName !== 'string') {
      throw new Error('Function name must be a non-empty string');
    }

    if (!originalPrompt || typeof originalPrompt !== 'string') {
      throw new Error('Original prompt must be a non-empty string');
    }

    const config = ConfigService.getDevKitConfig();

    // Enhanced function result prompt with clear structure and context
    const resultPrompt = `# Function Execution Result

## Function Called
**${functionName}**

## Result
\`\`\`json
${JSON.stringify(result, null, 2)}
\`\`\`

## Original Request
"${originalPrompt}"

## Analysis Instructions
1. **Review the function result** above carefully
2. **Understand what was accomplished** by the function call
3. **Determine next steps** based on the result and original request
4. **Continue helping** the user with their development task

## Guidelines
- If the result shows success, provide a summary and suggest next steps
- If the result shows an error, explain the issue and suggest solutions
- If more information is needed, ask the user specific questions
- If code changes are needed, use the writeFile function appropriately
- Keep responses clear, actionable, and focused on development tasks

Based on the function result, continue assisting the user:`;

    if (resultPrompt.length > 10000) {
      throw new Error('Function result prompt is too long (max 10000 characters)');
    }

    return this.withRetry(async () => {
      try {
        const response = await this.ai.models.generateContent({
          model: config.defaultModel,
          contents: resultPrompt,
          config: {
            temperature: 0.7,
            topK: 40,
            topP: 0.95,
            maxOutputTokens: 2048,
          },
        });

        const text = response.text;
        if (!text || text.trim().length === 0) {
          throw new Error('Empty response from Gemini API');
        }

        return text;
      } catch (error) {
        return this.handleApiError(error);
      }
    });
  }

  /**
   * Execute a function with retry logic
   */
  private async withRetry<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: Error = new Error('Unknown error');

    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error: any) {
        lastError = error instanceof Error ? error : new Error(String(error));

        // Don't retry on certain errors
        if (this.shouldNotRetry(error)) {
          throw lastError;
        }

        if (attempt < this.maxRetries) {
          const delay = this.baseDelay * Math.pow(2, attempt - 1); // Exponential backoff
          console.warn(`API call failed (attempt ${attempt}/${this.maxRetries}), retrying in ${delay}ms:`, error.message || error);
          await this.sleep(delay);
        }
      }
    }

    throw lastError;
  }

  /**
   * Handle API errors with specific error messages
   */
  private handleApiError(error: any): never {
    const errorMessage = error.message || String(error);
    const errorStatus = error.status;

    // Check HTTP status codes
    if (errorStatus === 400) {
      if (errorMessage.includes('API_KEY_INVALID') || errorMessage.includes('INVALID_ARGUMENT')) {
        throw new Error('Invalid API key. Please check your Gemini API key configuration.');
      }
      throw new Error('Request was rejected due to invalid parameters.');
    }

    if (errorStatus === 401 || errorStatus === 403) {
      throw new Error('API key does not have permission to access Gemini API.');
    }

    if (errorStatus === 429) {
      throw new Error('Rate limit exceeded. Please wait before making more requests.');
    }

    if (errorStatus === 500 || errorStatus === 502 || errorStatus === 503) {
      throw new Error('Gemini API is temporarily unavailable. Please try again later.');
    }

    if (errorStatus === 408 || errorStatus === 504) {
      throw new Error('Request timed out. Please try again.');
    }

    // Check for common error patterns in the message
    if (errorMessage.includes('API_KEY_INVALID') || errorMessage.includes('INVALID_ARGUMENT')) {
      throw new Error('Invalid API key. Please check your Gemini API key configuration.');
    }

    if (errorMessage.includes('PERMISSION_DENIED')) {
      throw new Error('API key does not have permission to access Gemini API.');
    }

    if (errorMessage.includes('RESOURCE_EXHAUSTED') || errorMessage.includes('QUOTA_EXCEEDED')) {
      throw new Error('Rate limit exceeded. Please wait before making more requests.');
    }

    if (errorMessage.includes('FAILED_PRECONDITION')) {
      throw new Error('Request was rejected due to invalid parameters.');
    }

    if (errorMessage.includes('UNAVAILABLE') || errorMessage.includes('SERVICE_UNAVAILABLE')) {
      throw new Error('Gemini API is temporarily unavailable. Please try again later.');
    }

    if (errorMessage.includes('DEADLINE_EXCEEDED') || errorMessage.includes('TIMEOUT')) {
      throw new Error('Request timed out. Please try again.');
    }

    // Handle network errors
    if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND' || error.code === 'ECONNRESET') {
      throw new Error('Network connection failed. Please check your internet connection.');
    }

    if (error.code === 'ETIMEDOUT') {
      throw new Error('Request timed out. Please try again.');
    }

    // Generic error
    throw new Error(`API request failed: ${errorMessage}`);
  }

  /**
   * Determine if an error should not be retried
   */
  private shouldNotRetry(error: any): boolean {
    const errorMessage = error.message || String(error);
    const errorStatus = error.status;

    // Don't retry on client errors (4xx)
    if (errorStatus >= 400 && errorStatus < 500) {
      return true;
    }

    // Don't retry on authentication errors
    if (errorMessage.includes('API_KEY_INVALID') ||
        errorMessage.includes('PERMISSION_DENIED') ||
        errorMessage.includes('INVALID_ARGUMENT')) {
      return true;
    }

    // Don't retry on quota exceeded
    if (errorMessage.includes('RESOURCE_EXHAUSTED') || errorMessage.includes('QUOTA_EXCEEDED')) {
      return true;
    }

    return false;
  }

  /**
   * Sleep for a given number of milliseconds
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
