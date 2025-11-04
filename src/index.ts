#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { configureCommand } from './commands/configure';
import { handlePrompt } from './commands/prompt';

// Check terminal capabilities
const supportsColor = () => {
  // Check if NO_COLOR environment variable is set
  if (process.env.NO_COLOR) {
    return false;
  }

  // Check if FORCE_COLOR is set
  if (process.env.FORCE_COLOR) {
    return true;
  }

  // Check if running in CI
  if (process.env.CI || process.env.CONTINUOUS_INTEGRATION) {
    return true;
  }

  // Check if stdout is a TTY and supports color
  return process.stdout.isTTY && process.stdout.getColorDepth() > 1;
};

// Configure chalk based on terminal capabilities
if (!supportsColor()) {
  chalk.level = 0; // Disable colors
}

// Check for minimum Node.js version
const MIN_NODE_VERSION = 18;
const currentNodeVersion = parseInt(process.version.slice(1).split('.')[0]);

if (currentNodeVersion < MIN_NODE_VERSION) {
  console.error(`❌ Gemini DevKit requires Node.js ${MIN_NODE_VERSION}.0.0 or higher.`);
  console.error(`Current version: ${process.version}`);
  console.error('Please upgrade Node.js and try again.');
  process.exit(1);
}

const program = new Command();

program
  .name('devkit')
  .description('A secure CLI tool that bridges Google\'s Gemini AI with local development environments')
  .version('1.0.0')
  .argument('[prompt]', 'The prompt to send to Gemini AI')
  .option('-v, --verbose', 'Enable verbose output')
  .action(async (prompt: string | undefined, options: { verbose: boolean }) => {
    if (prompt) {
      // Handle prompt directly
      await handlePrompt(prompt, { verbose: options.verbose });
    } else {
      // Show help if no prompt provided
      program.help();
    }
  });

// Add configure command
program.addCommand(configureCommand);

// Handle unhandled promise rejections
process.on('unhandledRejection', (error) => {
  console.error(chalk.red('❌ Unhandled promise rejection:'), error);
  console.error(chalk.gray('This is a bug. Please report it with the error details above.'));
  process.exit(1);
});

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  console.error(chalk.red('❌ Uncaught exception:'), error);
  console.error(chalk.gray('This is a bug. Please report it with the error details above.'));
  process.exit(1);
});

// Handle graceful shutdown signals
process.on('SIGINT', () => {
  console.log(chalk.yellow('\n⚠️  Received SIGINT, shutting down gracefully...'));
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log(chalk.yellow('\n⚠️  Received SIGTERM, shutting down gracefully...'));
  process.exit(0);
});

// Handle warnings
process.on('warning', (warning) => {
  console.warn(chalk.yellow('⚠️  Warning:'), warning.message);
});

// Check for required environment
if (!process.stdout.isTTY && !process.env.CI) {
  console.warn(chalk.yellow('⚠️  Running in non-interactive mode. Some features may not work correctly.'));
}

program.parse();
