import inquirer from 'inquirer';
import * as fs from 'fs';
import * as path from 'path';
import { diffChars, diffLines } from 'diff';
import chalk from 'chalk';
import ora, { Ora } from 'ora';
import { ReadFileArgs, WriteFileArgs, AskUserArgs } from '../types';
import { PermissionService } from './permissions';

export class InteractiveService {
  private permissionService: PermissionService;
  private currentSpinner: Ora | null = null;

  constructor(cwd: string = process.cwd()) {
    this.permissionService = new PermissionService(cwd);
  }

  /**
   * Start a loading spinner
   */
  startSpinner(message: string): Ora {
    if (this.currentSpinner) {
      this.currentSpinner.stop();
    }

    this.currentSpinner = ora({
      text: message,
      spinner: 'dots',
      color: 'cyan'
    }).start();

    return this.currentSpinner;
  }

  /**
   * Stop the current spinner with success
   */
  stopSpinnerSuccess(message?: string): void {
    if (this.currentSpinner) {
      this.currentSpinner.succeed(message);
      this.currentSpinner = null;
    }
  }

  /**
   * Stop the current spinner with failure
   */
  stopSpinnerFail(message?: string): void {
    if (this.currentSpinner) {
      this.currentSpinner.fail(message);
      this.currentSpinner = null;
    }
  }

  /**
   * Stop the current spinner with warning
   */
  stopSpinnerWarn(message?: string): void {
    if (this.currentSpinner) {
      this.currentSpinner.warn(message);
      this.currentSpinner = null;
    }
  }

  /**
   * Stop the current spinner with info
   */
  stopSpinnerInfo(message?: string): void {
    if (this.currentSpinner) {
      this.currentSpinner.info(message);
      this.currentSpinner = null;
    }
  }

  /**
   * Update spinner text
   */
  updateSpinner(message: string): void {
    if (this.currentSpinner) {
      this.currentSpinner.text = message;
    }
  }

  /**
   * Prompt user for permission to read files
   */
  async promptReadFiles(args: ReadFileArgs): Promise<string[]> {
    console.log(); // Add spacing

    // Validate input
    if (!args || !Array.isArray(args.files)) {
      this.showError('Invalid file read request: missing or invalid files array');
      return [];
    }

    const { files } = args;

    if (files.length === 0) {
      this.showWarning('No files requested to read');
      return [];
    }

    // Show initial status
    this.showInfo(`AI wants to read ${files.length} file${files.length > 1 ? 's' : ''}`);

    // Validate file paths
    const validFiles = files.filter(file => {
      if (!file || typeof file !== 'string' || file.trim().length === 0) {
        this.showError(`Invalid file path: ${file}`);
        return false;
      }
      return true;
    });

    if (validFiles.length === 0) {
      this.showError('No valid files to read');
      return [];
    }

    if (validFiles.length === 1) {
      const file = validFiles[0];
      const permission = this.permissionService.checkReadPermission(file);

      if (!permission.allowed) {
        this.showError(`Cannot read ${file}: ${permission.reason}`);
        return [];
      }

      // Show file information
      console.log(chalk.blue('📖 File Read Request:'));
      console.log(`   ${chalk.cyan('File:')} ${file}`);
      console.log(`   ${chalk.gray('Purpose:')} The AI assistant needs to read this file to help with your development task`);
      console.log();

      try {
        const spinner = this.startSpinner('Waiting for your decision...');
        const { approved } = await inquirer.prompt({
          type: 'confirm',
          name: 'approved',
          message: 'Allow this file to be read?',
          default: false,
        });
        this.stopSpinnerInfo();

        if (approved) {
          this.showSuccess(`File access granted for ${file}`);
          return [file];
        } else {
          this.showWarning(`File access denied for ${file}`);
          return [];
        }
      } catch (error: any) {
        this.stopSpinnerFail();
        // Handle Ctrl+C or other interruptions
        if (error.isTtyError) {
          this.showError('Prompt couldn\'t be rendered in the current environment');
        } else if (error.message === 'User force closed the prompt with 0 null') {
          this.showWarning('File read cancelled by user');
        } else {
          this.showError(`Error during prompt: ${error.message || error}`);
        }
        return [];
      }
    }

    // Multiple files - show summary and options
    console.log(chalk.blue('📚 Multiple File Read Request:'));
    console.log(chalk.gray(`The AI assistant wants to read ${validFiles.length} files to help with your development task.`));
    console.log();

    // Show file permissions status
    validFiles.forEach((file, index) => {
      const permission = this.permissionService.checkReadPermission(file);
      const status = permission.allowed
        ? chalk.green('✅ Allowed')
        : chalk.red(`❌ Blocked (${permission.reason})`);
      console.log(`  ${index + 1}. ${status} - ${chalk.cyan(file)}`);
    });
    console.log();

    const allowedFiles = validFiles.filter(file =>
      this.permissionService.checkReadPermission(file).allowed
    );

    if (allowedFiles.length === 0) {
      this.showError('No files are allowed to be read according to current permissions');
      return [];
    }

      try {
        const spinner = this.startSpinner('Waiting for your decision...');
        const { choice } = await inquirer.prompt({
          type: 'list',
          name: 'choice',
          message: `Choose how to proceed with file reading (${allowedFiles.length} files available):`,
          choices: [
            { name: `✅ Read all ${allowedFiles.length} allowed files`, value: 'all' },
            { name: '🎯 Select specific files to read', value: 'select' },
            { name: '❌ Deny all file reads', value: 'none' },
          ],
        });
        this.stopSpinnerInfo();

        if (choice === 'none') {
          this.showWarning('All file reads denied by user');
          return [];
        }

        if (choice === 'all') {
          this.showSuccess(`Access granted for all ${allowedFiles.length} files`);
          return allowedFiles;
        }

        // Select specific files
        const selectSpinner = this.startSpinner('Waiting for file selection...');
        const { selectedFiles } = await inquirer.prompt({
          type: 'checkbox',
          name: 'selectedFiles',
          message: 'Select which files to read (use spacebar to toggle, enter to confirm):',
          choices: allowedFiles.map(file => ({
            name: `${chalk.cyan(file)}`,
            value: file,
            checked: false,
          })),
          validate: (answer) => {
            if (answer.length === 0) {
              return 'You must select at least one file to read.';
            }
            return true;
          },
          pageSize: 10,
        });
        this.stopSpinnerInfo();

        this.showSuccess(`Access granted for ${selectedFiles.length} selected files`);
        return selectedFiles;
    } catch (error: any) {
      // Handle Ctrl+C or other interruptions
      if (error.isTtyError) {
        console.log(chalk.red('❌ Prompt couldn\'t be rendered in the current environment'));
      } else if (error.message === 'User force closed the prompt with 0 null') {
        console.log(chalk.yellow('⚠️  File selection cancelled by user'));
      } else {
        console.log(chalk.red('❌ Error during file selection:', error.message || error));
      }
      return [];
    }
  }

  /**
   * Prompt user to review and approve file changes
   */
  async promptWriteFile(args: WriteFileArgs): Promise<{ approved: boolean; feedback?: string }> {
    console.log(); // Add spacing

    // Validate input
    if (!args || typeof args !== 'object') {
      this.showError('Invalid write request: missing arguments');
      return { approved: false };
    }

    const { file, content } = args;

    if (!file || typeof file !== 'string' || file.trim().length === 0) {
      this.showError('Invalid write request: missing or invalid file path');
      return { approved: false };
    }

    if (!content || typeof content !== 'string') {
      this.showError('Invalid write request: missing or invalid content');
      return { approved: false };
    }

    // Check content size (50MB limit for display)
    if (content.length > 50 * 1024 * 1024) {
      this.showError('Content too large to display for approval (max 50MB)');
      return { approved: false };
    }

    // Show initial status
    this.showInfo(`AI wants to modify ${file} (${(content.length / 1024).toFixed(1)}KB)`);

    // Check write permission
    const permission = this.permissionService.checkWritePermission(file);
    if (!permission.allowed) {
      this.showError(`Cannot write to ${file}: ${permission.reason}`);
      return { approved: false };
    }

    // Read current file content if it exists
    let currentContent = '';
    const fullPath = path.resolve(this.permissionService.getProjectRoot(), file);

    const readSpinner = this.startSpinner('Analyzing current file...');
    try {
      if (fs.existsSync(fullPath)) {
        const stats = fs.statSync(fullPath);
        // Check if current file is too large to diff (10MB limit)
        if (stats.size > 10 * 1024 * 1024) {
          this.stopSpinnerWarn(`Current file is large (${(stats.size / 1024 / 1024).toFixed(1)}MB), diff may be truncated`);
        } else {
          this.stopSpinnerSuccess('File analysis complete');
        }
        currentContent = fs.readFileSync(fullPath, 'utf-8');
      } else {
        this.stopSpinnerSuccess('New file will be created');
      }
    } catch (error: any) {
      this.stopSpinnerFail(`Error reading current file: ${error.message || error}`);
      return { approved: false };
    }

    // Generate and display diff
    console.log(chalk.blue(`\n📝 Code Changes Proposed for ${chalk.cyan(file)}:`));
    console.log(chalk.gray('Below is a diff showing the AI\'s proposed changes. Please review carefully.'));
    console.log(chalk.gray('─'.repeat(80)));

    if (currentContent === content) {
      console.log(chalk.yellow('📋 No changes detected - file content is identical.'));
      console.log(chalk.gray('─'.repeat(80)));
      console.log();
      return { approved: true }; // No changes needed
    } else {
      const differences = diffLines(currentContent, content, { newlineIsToken: false });
      const stats = { added: 0, removed: 0 };

      differences.forEach(part => {
        if (part.added) {
          stats.added += part.count || 0;
          const lines = part.value.replace(/\n$/, '').split('\n');
          lines.forEach(line => console.log(chalk.green(`+ ${line}`)));
        } else if (part.removed) {
          stats.removed += part.count || 0;
          const lines = part.value.replace(/\n$/, '').split('\n');
          lines.forEach(line => console.log(chalk.red(`- ${line}`)));
        } else {
          // Show context lines in dimmed color (limited)
          const contextLines = part.value.split('\n').slice(0, -1);
          if (contextLines.length > 0 && contextLines.length <= 3) {
            console.log(chalk.gray(`  ${contextLines.join('\n  ')}`));
          }
        }
      });

      console.log(chalk.gray('─'.repeat(80)));
      console.log(chalk.blue(`📊 Summary: ${stats.added} lines added, ${stats.removed} lines removed`));
      console.log();
    }

    try {
      const spinner = this.startSpinner('Waiting for your decision...');
      const { choice } = await inquirer.prompt({
        type: 'list',
        name: 'choice',
        message: 'Review the changes above and choose how to proceed:',
        choices: [
          { name: '✅ Accept and apply these changes', value: 'accept' },
          { name: '❌ Decline - keep original file unchanged', value: 'decline' },
          { name: '💬 Provide feedback for AI to improve', value: 'feedback' },
        ],
      });
      this.stopSpinnerInfo();

      if (choice === 'accept') {
        this.showSuccess('Changes approved - file will be updated');
        return { approved: true };
      }

      if (choice === 'decline') {
        this.showWarning('Changes declined - original file will remain unchanged');
        return { approved: false };
      }

      // Get feedback
      const feedbackSpinner = this.startSpinner('Waiting for feedback...');
      const { feedback } = await inquirer.prompt({
        type: 'input',
        name: 'feedback',
        message: '💬 Describe what needs to be improved or changed in the proposed code:',
        validate: (input: string) => {
          const trimmed = input.trim();
          if (trimmed.length === 0) {
            return 'Feedback cannot be empty - please explain what needs to be changed';
          }
          if (trimmed.length > 1000) {
            return 'Feedback is too long (max 1000 characters). Please be more concise.';
          }
          if (trimmed.length < 10) {
            return 'Please provide more specific feedback (at least 10 characters)';
          }
          return true;
        },
      });
      this.stopSpinnerInfo();

      this.showInfo('Feedback recorded - AI will improve the changes');
      return { approved: false, feedback: feedback.trim() };
    } catch (error: any) {
      this.stopSpinnerFail();
      // Handle Ctrl+C or other interruptions
      if (error.isTtyError) {
        this.showError('Prompt couldn\'t be rendered in the current environment');
      } else if (error.message === 'User force closed the prompt with 0 null') {
        this.showWarning('File change review cancelled by user');
      } else {
        this.showError(`Error during change review: ${error.message || error}`);
      }
      return { approved: false };
    }
  }

  /**
   * Prompt user with a question from the AI
   */
  async promptUserQuestion(args: AskUserArgs): Promise<string> {
    console.log(); // Add spacing

    // Validate input
    if (!args || typeof args !== 'object') {
      this.showError('Invalid question request: missing arguments');
      return '';
    }

    const { question } = args;

    if (!question || typeof question !== 'string' || question.trim().length === 0) {
      this.showError('Invalid question request: missing or empty question');
      return '';
    }

    // Check question length
    if (question.length > 1000) {
      this.showWarning('Question is quite long, it may be truncated in display');
    }

    console.log(chalk.blue('🤔 AI Assistant Needs Clarification:'));
    console.log(chalk.gray('The AI needs additional information to help with your development task.'));
    console.log();

    try {
      const spinner = this.startSpinner('Waiting for your answer...');
      const { answer } = await inquirer.prompt({
        type: 'input',
        name: 'answer',
        message: `${chalk.cyan('Q:')} ${question}`,
        validate: (input: string) => {
          const trimmed = input.trim();
          if (trimmed.length === 0) {
            return 'Please provide an answer to help the AI assistant';
          }
          if (trimmed.length > 5000) {
            return 'Answer is too long (max 5000 characters). Please be more concise.';
          }
          return true;
        },
      });
      this.stopSpinnerInfo();

      const trimmedAnswer = answer.trim();
      this.showSuccess(`Answer recorded (${trimmedAnswer.length} characters)`);
      return trimmedAnswer;
    } catch (error: any) {
      this.stopSpinnerFail();
      // Handle Ctrl+C or other interruptions
      if (error.isTtyError) {
        this.showError('Prompt couldn\'t be rendered in the current environment');
      } else if (error.message === 'User force closed the prompt with 0 null') {
        this.showWarning('Question response cancelled by user');
      } else {
        this.showError(`Error during question response: ${error.message || error}`);
      }
      return '';
    }
  }

  /**
   * Display a success message
   */
  showSuccess(message: string): void {
    console.log(chalk.green(`✅ ${message}`));
  }

  /**
   * Display an error message
   */
  showError(message: string): void {
    console.log(chalk.red(`❌ ${message}`));
  }

  /**
   * Display an info message
   */
  showInfo(message: string): void {
    console.log(chalk.blue(`ℹ️  ${message}`));
  }

  /**
   * Display a warning message
   */
  showWarning(message: string): void {
    console.log(chalk.yellow(`⚠️  ${message}`));
  }
}
