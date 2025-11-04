import { Command } from 'commander';
import inquirer from 'inquirer';
import chalk from 'chalk';
import { ConfigService } from '../services/config';

export const configureCommand = new Command('configure')
  .description('Configure Gemini DevKit settings')
  .action(async () => {
    try {
      console.log(chalk.blue('🔧 Gemini DevKit Configuration\n'));

      // Check if running in non-interactive environment
      if (!process.stdout.isTTY && !process.env.CI) {
        console.error(chalk.red('❌ Configuration requires an interactive terminal.'));
        console.error(chalk.gray('Please run this command in a terminal that supports user input.'));
        process.exit(1);
      }

      // Check if API key is already configured
      const existingKey = await ConfigService.getApiKey();
      if (existingKey) {
        console.log(chalk.green('✓ API key is already configured'));

        const { reconfigure } = await inquirer.prompt({
          type: 'confirm',
          name: 'reconfigure',
          message: 'Would you like to update your API key?',
          default: false,
        });

        if (!reconfigure) {
          console.log(chalk.blue('Configuration unchanged.'));
          return;
        }
      }

      // Prompt for API key with enhanced validation
      const { apiKey } = await inquirer.prompt({
        type: 'password',
        name: 'apiKey',
        message: 'Enter your Google Gemini API key:',
        mask: '*',
        validate: (input: string) => {
          if (!input || input.trim().length === 0) {
            return 'API key cannot be empty';
          }

          const trimmed = input.trim();

          if (!trimmed.startsWith('AIza')) {
            return 'API key should start with "AIza" (this is the standard prefix for Google API keys)';
          }

          if (trimmed.length < 35 || trimmed.length > 45) {
            return 'API key length appears incorrect (should be around 39 characters)';
          }

          // Check for valid characters
          const validPattern = /^[A-Za-z0-9_-]+$/;
          if (!validPattern.test(trimmed)) {
            return 'API key contains invalid characters';
          }

          return true;
        },
      });

      // Validate API key format before storing
      if (!ConfigService.isValidApiKeyFormat(apiKey)) {
        console.error(chalk.red('❌ API key validation failed. Please check your key and try again.'));
        process.exit(1);
      }

      // Store the API key securely
      await ConfigService.setApiKey(apiKey.trim());

      console.log(chalk.green('\n✅ Configuration saved successfully!'));
      console.log(chalk.blue('You can now use the devkit command to interact with Gemini AI.'));

      // Test the configuration
      console.log(chalk.gray('\nTesting configuration...'));
      try {
        const testKey = await ConfigService.getApiKey();
        if (testKey) {
          console.log(chalk.green('✓ API key retrieval test passed'));
        } else {
          console.warn(chalk.yellow('⚠️  API key retrieval test failed - you may need to reconfigure'));
        }
      } catch (error) {
        console.warn(chalk.yellow('⚠️  API key test failed, but configuration was saved'));
      }

    } catch (error: any) {
      if (error.isTtyError) {
        console.error(chalk.red('❌ Cannot run configuration in this environment.'));
        console.error(chalk.gray('This command requires an interactive terminal.'));
      } else if (error.message === 'User force closed the prompt with 0 null') {
        console.log(chalk.yellow('⚠️  Configuration cancelled by user.'));
      } else {
        console.error(chalk.red('❌ Configuration failed:'), error.message || error);
      }
      process.exit(1);
    }
  });
