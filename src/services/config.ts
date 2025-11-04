import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import keytar from 'keytar';
import { DevKitConfig, ProjectConfig } from '../types';

const CONFIG_DIR = path.join(os.homedir(), '.gemini-devkit');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');
const SERVICE_NAME = 'gemini-devkit';
const ACCOUNT_NAME = 'api-key';

export class ConfigService {
  private static ensureConfigDir(): void {
    if (!fs.existsSync(CONFIG_DIR)) {
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
    }
  }

  static async getApiKey(): Promise<string | null> {
    try {
      const key = await keytar.getPassword(SERVICE_NAME, ACCOUNT_NAME);
      if (!key) {
        return null;
      }

      // Basic validation of API key format
      if (!this.isValidApiKeyFormat(key)) {
        console.warn('Stored API key appears to be in invalid format');
        return null;
      }

      return key;
    } catch (error: any) {
      // Handle specific keychain errors
      if (error.code === 'EACCES' || error.code === 'EPERM') {
        console.error('Permission denied accessing keychain. Please check system permissions.');
      } else if (error.code === 'ENOENT') {
        console.warn('Keychain service not available on this system.');
      } else {
        console.warn('Failed to retrieve API key from keychain:', error.message || error);
      }
      return null;
    }
  }

  static async setApiKey(apiKey: string): Promise<void> {
    if (!apiKey || typeof apiKey !== 'string') {
      throw new Error('API key must be a non-empty string');
    }

    if (!this.isValidApiKeyFormat(apiKey)) {
      throw new Error('API key appears to be in invalid format. Gemini API keys should start with "AIza"');
    }

    try {
      this.ensureConfigDir();
      await keytar.setPassword(SERVICE_NAME, ACCOUNT_NAME, apiKey.trim());

      // Also store in config file for backup (without the key itself)
      const config: DevKitConfig = {
        defaultModel: 'gemini-2.0-flash',
      };
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
    } catch (error: any) {
      // Handle specific keychain errors
      if (error.code === 'EACCES' || error.code === 'EPERM') {
        throw new Error('Permission denied accessing keychain. Please check system permissions or run with elevated privileges.');
      } else if (error.code === 'ENOSPC') {
        throw new Error('Insufficient disk space to store API key.');
      } else {
        throw new Error(`Failed to store API key: ${error.message || error}`);
      }
    }
  }

  /**
   * Basic validation of Gemini API key format
   */
  static isValidApiKeyFormat(apiKey: string): boolean {
    if (!apiKey || typeof apiKey !== 'string') {
      return false;
    }

    const trimmed = apiKey.trim();

    // Gemini API keys start with "AIza"
    if (!trimmed.startsWith('AIza')) {
      return false;
    }

    // Should be reasonably long (39 characters for current format)
    if (trimmed.length < 35 || trimmed.length > 45) {
      return false;
    }

    // Should only contain valid characters
    const validPattern = /^[A-Za-z0-9_-]+$/;
    return validPattern.test(trimmed);
  }

  static getDevKitConfig(): DevKitConfig {
    try {
      if (!fs.existsSync(CONFIG_FILE)) {
        return {
          defaultModel: 'gemini-2.0-flash',
        };
      }

      const configData = fs.readFileSync(CONFIG_FILE, 'utf-8');
      return JSON.parse(configData) as DevKitConfig;
    } catch (error: any) {
      console.warn('Failed to load config file, using defaults:', error.message || error);
      return {
        defaultModel: 'gemini-2.0-flash',
      };
    }
  }

  static getProjectConfig(cwd: string = process.cwd()): ProjectConfig {
    const configPath = path.join(cwd, 'configs', 'files.json');

    try {
      // Check if configs directory exists
      const configDir = path.dirname(configPath);
      if (!fs.existsSync(configDir)) {
        console.info('Config directory not found, using secure defaults');
        return this.getSecureDefaults();
      }

      if (!fs.existsSync(configPath)) {
        console.info('Project config file not found, using secure defaults');
        return this.getSecureDefaults();
      }

      // Check file size (prevent loading extremely large files)
      const stats = fs.statSync(configPath);
      if (stats.size > 1024 * 1024) { // 1MB limit
        console.warn('Config file is too large, using secure defaults');
        return this.getSecureDefaults();
      }

      const configData = fs.readFileSync(configPath, 'utf-8');

      // Check for empty file
      if (!configData.trim()) {
        console.warn('Config file is empty, using secure defaults');
        return this.getSecureDefaults();
      }

      const config = JSON.parse(configData) as Partial<ProjectConfig>;

      // Validate and merge with defaults
      return this.validateAndMergeConfig(config);

    } catch (error: any) {
      if (error instanceof SyntaxError) {
        console.warn('Config file contains invalid JSON, using secure defaults:', error.message);
      } else if (error.code === 'EACCES' || error.code === 'EPERM') {
        console.warn('Permission denied reading config file, using secure defaults');
      } else if (error.code === 'ENOTDIR') {
        console.warn('Invalid config directory path, using secure defaults');
      } else {
        console.warn('Failed to load project config, using secure defaults:', error.message || error);
      }
      return this.getSecureDefaults();
    }
  }

  /**
   * Get secure default configuration
   */
  private static getSecureDefaults(): ProjectConfig {
    return {
      denyReadByDefault: true,
      allowedReadFiles: [],
      denyWriteByDefault: true,
      allowedWriteFiles: [],
    };
  }

  /**
   * Validate and merge config with defaults
   */
  private static validateAndMergeConfig(config: Partial<ProjectConfig>): ProjectConfig {
    // Validate array types
    const validateStringArray = (arr: any): string[] => {
      if (!Array.isArray(arr)) return [];
      return arr.filter(item => typeof item === 'string' && item.trim().length > 0);
    };

    return {
      denyReadByDefault: typeof config.denyReadByDefault === 'boolean' ? config.denyReadByDefault : true,
      allowedReadFiles: validateStringArray(config.allowedReadFiles),
      denyWriteByDefault: typeof config.denyWriteByDefault === 'boolean' ? config.denyWriteByDefault : true,
      allowedWriteFiles: validateStringArray(config.allowedWriteFiles),
    };
  }

  static findProjectRoot(cwd: string = process.cwd()): string {
    try {
      // Validate input directory
      if (!cwd || typeof cwd !== 'string') {
        console.warn('Invalid current directory provided, using process.cwd()');
        cwd = process.cwd();
      }

      // Resolve to absolute path
      const absoluteCwd = path.resolve(cwd);

      // Check if the directory exists
      if (!fs.existsSync(absoluteCwd)) {
        console.warn('Current directory does not exist, using process.cwd()');
        return process.cwd();
      }

      let currentDir = absoluteCwd;
      let iterations = 0;
      const maxIterations = 100; // Prevent infinite loops

      while (currentDir !== path.dirname(currentDir) && iterations < maxIterations) {
        try {
          const packageJsonPath = path.join(currentDir, 'package.json');

          // Check if package.json exists and is readable
          if (fs.existsSync(packageJsonPath)) {
            const stats = fs.statSync(packageJsonPath);
            if (stats.isFile() && stats.size > 0) {
              // Quick validation that it's valid JSON
              const content = fs.readFileSync(packageJsonPath, 'utf-8');
              if (content.trim().startsWith('{')) {
                return currentDir;
              }
            }
          }
        } catch (error: any) {
          // Continue searching if we can't read this directory
          console.debug(`Cannot access directory ${currentDir}: ${error.message || error}`);
        }

        currentDir = path.dirname(currentDir);
        iterations++;
      }

      // Fallback to current directory if no package.json found or too many iterations
      if (iterations >= maxIterations) {
        console.warn('Reached maximum directory traversal limit, using current directory');
      } else {
        console.info('No package.json found, using current directory as project root');
      }

      return cwd;
    } catch (error: any) {
      console.warn('Error finding project root, using current directory:', error.message || error);
      return process.cwd();
    }
  }
}
