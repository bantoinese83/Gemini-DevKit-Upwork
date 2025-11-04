import { Command } from 'commander';
import chalk from 'chalk';
import * as fs from 'fs';
import * as path from 'path';
import { ConfigService } from '../services/config';
import { GeminiService } from '../services/gemini';
import { InteractiveService } from '../services/interactive';
import { ConversationTurn, FunctionCall } from '../types';

export const devkitCommand = new Command('devkit')
  .description('Interact with Gemini AI for code assistance')
  .argument('<prompt>', 'The prompt to send to Gemini AI')
  .option('-v, --verbose', 'Enable verbose output')
  .action(async (prompt: string, options: { verbose: boolean }) => {
    try {
      // Check if API key is configured
      const apiKey = await ConfigService.getApiKey();
      if (!apiKey) {
        console.log(chalk.red('❌ API key not configured.'));
        console.log(chalk.blue('Please run:'), chalk.cyan('devkit configure'));
        process.exit(1);
      }

      // Initialize services
      const geminiService = new GeminiService(apiKey);
      const interactiveService = new InteractiveService();

      if (options.verbose) {
        console.log(chalk.gray('🤖 Initializing Gemini AI session...'));
      }

      // Send initial prompt
      let response = await geminiService.sendPrompt(prompt);
      let functionCalls = geminiService.parseFunctionCalls(response);

      // If no function calls, just display the response
      if (functionCalls.length === 0) {
        console.log(chalk.green('\n🤖 Gemini:'));
        console.log(response);
        return;
      }

      // Process function calls
      for (const functionCall of functionCalls) {
        if (options.verbose) {
          console.log(chalk.gray(`🔧 Function call: ${functionCall.name}`));
        }

        let functionResult: any = null;

        try {
          switch (functionCall.name) {
            case 'readFile':
              const approvedFiles = await interactiveService.promptReadFiles(functionCall.args);
              if (approvedFiles.length > 0) {
                const fileContents: Record<string, string> = {};

                for (const file of approvedFiles) {
                  const fullPath = path.resolve(interactiveService['permissionService'].getProjectRoot(), file);
                  try {
                    const content = fs.readFileSync(fullPath, 'utf-8');
                    fileContents[file] = content;
                    if (options.verbose) {
                      console.log(chalk.gray(`📖 Read ${file} (${content.length} chars)`));
                    }
                  } catch (error) {
                    console.warn(chalk.yellow(`Warning: Could not read ${file}: ${error}`));
                  }
                }

                functionResult = {
                  success: true,
                  files: fileContents,
                };
              } else {
                functionResult = {
                  success: false,
                  reason: 'User denied permission to read files',
                };
              }
              break;

            case 'writeFile':
              const writeResult = await interactiveService.promptWriteFile(functionCall.args);
              if (writeResult.approved) {
                const fullPath = path.resolve(interactiveService['permissionService'].getProjectRoot(), functionCall.args.file);
                try {
                  // Ensure directory exists
                  const dir = path.dirname(fullPath);
                  if (!fs.existsSync(dir)) {
                    fs.mkdirSync(dir, { recursive: true });
                  }

                  fs.writeFileSync(fullPath, functionCall.args.content, 'utf-8');
                  interactiveService.showSuccess(`Successfully updated ${functionCall.args.file}`);
                  functionResult = {
                    success: true,
                    message: 'File updated successfully',
                  };
                } catch (error) {
                  interactiveService.showError(`Failed to write file: ${error}`);
                  functionResult = {
                    success: false,
                    reason: `Failed to write file: ${error}`,
                  };
                }
              } else {
                if (writeResult.feedback) {
                  functionResult = {
                    success: false,
                    reason: 'User declined changes',
                    feedback: writeResult.feedback,
                  };
                } else {
                  functionResult = {
                    success: false,
                    reason: 'User declined changes',
                  };
                }
              }
              break;

            case 'askUser':
              const userAnswer = await interactiveService.promptUserQuestion(functionCall.args);
              functionResult = {
                success: true,
                answer: userAnswer,
              };
              break;

            default:
              functionResult = {
                success: false,
                reason: `Unknown function: ${functionCall.name}`,
              };
          }
        } catch (error) {
          functionResult = {
            success: false,
            reason: `Function execution failed: ${error}`,
          };
        }

        // Send function result back to AI
        if (options.verbose) {
          console.log(chalk.gray('📤 Sending function result back to AI...'));
        }

        const followUpResponse = await geminiService.sendFunctionResult(
          functionCall.name,
          functionResult,
          prompt
        );

        console.log(chalk.green('\n🤖 Gemini:'));
        console.log(followUpResponse);
      }

    } catch (error) {
      console.error(chalk.red('❌ Error:'), error);
      if (options.verbose) {
        console.error(error);
      }
      process.exit(1);
    }
  });
