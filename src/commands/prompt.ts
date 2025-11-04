import { ConfigService } from '../services/config';
import { GeminiService } from '../services/gemini';
import { InteractiveService } from '../services/interactive';
import { FunctionCall } from '../types';
import chalk from 'chalk';
import ora from 'ora';

export async function handlePrompt(prompt: string, options: { verbose?: boolean } = {}): Promise<void> {
  try {
    // Check if API key is configured
    const keySpinner = ora({
      text: '🔐 Checking API configuration...',
      color: 'yellow'
    }).start();

    const apiKey = await ConfigService.getApiKey();
    if (!apiKey) {
      keySpinner.fail('API key not configured');
      console.log(chalk.red('❌ API key not configured.'));
      console.log(chalk.blue('Please run:'), chalk.cyan('devkit configure'));
      process.exit(1);
    }

    keySpinner.succeed('API key verified');

    // Initialize services
    const geminiService = new GeminiService(apiKey);
    const interactiveService = new InteractiveService();

    if (options.verbose) {
      console.log(chalk.gray('🤖 Initializing Gemini AI session...'));
    }

    // Send initial prompt with loading indicator
    const promptSpinner = ora({
      text: '🤖 Thinking...',
      color: 'cyan',
      spinner: 'dots'
    }).start();

    let response: string;
    let functionCalls: FunctionCall[];

    try {
      response = await geminiService.sendPrompt(prompt);
      functionCalls = geminiService.parseFunctionCalls(response);
      promptSpinner.succeed('AI response received');
    } catch (error: any) {
      promptSpinner.fail('Failed to get AI response');
      throw error;
    }

    // If no function calls, just display the response
    if (functionCalls.length === 0) {
      console.log(chalk.green('\n🤖 Gemini:'));
      console.log(response);
      return;
    }

    // Process function calls
    for (const functionCall of functionCalls) {
      if (options.verbose) {
        console.log(chalk.gray(`🔧 Processing: ${functionCall.name}`));
      }

      let functionResult: any = null;

      try {
        switch (functionCall.name) {
          case 'readFile':
            const approvedFiles = await interactiveService.promptReadFiles(functionCall.args);
            if (approvedFiles.length > 0) {
              const fileSpinner = ora({
                text: `📖 Reading ${approvedFiles.length} file${approvedFiles.length > 1 ? 's' : ''}...`,
                color: 'blue'
              }).start();

              const fileContents: Record<string, string> = {};

              for (const file of approvedFiles) {
                const fullPath = await new Promise<string>((resolve) => {
                  // Use the permission service to get the full path
                  const permissionService = new (require('../services/permissions').PermissionService)();
                  resolve(require('path').resolve(permissionService.getProjectRoot(), file));
                });

                try {
                  const fs = require('fs');
                  const content = fs.readFileSync(fullPath, 'utf-8');
                  fileContents[file] = content;
                  if (options.verbose) {
                    console.log(chalk.gray(`   ✓ ${file} (${content.length} chars)`));
                  }
                } catch (error: any) {
                  console.warn(chalk.yellow(`   ⚠️ Could not read ${file}: ${error.message || error}`));
                }
              }

              fileSpinner.succeed(`Read ${Object.keys(fileContents).length} files successfully`);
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
              const writeSpinner = ora({
                text: `💾 Writing to file...`,
                color: 'green'
              }).start();

              const fullPath = await new Promise<string>((resolve) => {
                const permissionService = new (require('../services/permissions').PermissionService)();
                resolve(require('path').resolve(permissionService.getProjectRoot(), functionCall.args.file));
              });

              try {
                const fs = require('fs');
                const path = require('path');

                // Ensure directory exists
                const dir = path.dirname(fullPath);
                if (!fs.existsSync(dir)) {
                  fs.mkdirSync(dir, { recursive: true });
                }

                fs.writeFileSync(fullPath, functionCall.args.content, 'utf-8');
                writeSpinner.succeed(`Updated ${functionCall.args.file}`);
                functionResult = {
                  success: true,
                  message: 'File updated successfully',
                };
              } catch (error: any) {
                writeSpinner.fail(`Failed to write file: ${error.message || error}`);
                functionResult = {
                  success: false,
                  reason: `Failed to write file: ${error.message || error}`,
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
      } catch (error: any) {
        functionResult = {
          success: false,
          reason: `Function execution failed: ${error.message || error}`,
        };
      }

      // Send function result back to AI
      const followupSpinner = ora({
        text: '📤 Sending results to AI...',
        color: 'cyan'
      }).start();

      try {
        const followUpResponse = await geminiService.sendFunctionResult(
          functionCall.name,
          functionResult,
          prompt
        );
        followupSpinner.succeed('AI processed results');

        console.log(chalk.green('\n🤖 Gemini:'));
        console.log(followUpResponse);
      } catch (error: any) {
        followupSpinner.fail('Failed to send results to AI');
        throw error;
      }
    }

  } catch (error: any) {
    console.error(chalk.red('❌ Error:'), error.message || error);
    if (options.verbose) {
      console.error(error);
    }
    process.exit(1);
  }
}
