import * as path from 'path';
import * as fs from 'fs';
import { minimatch } from 'minimatch';
import { ProjectConfig, FilePermissionResult } from '../types';
import { ConfigService } from './config';

export class PermissionService {
  private projectConfig: ProjectConfig;
  private projectRoot: string;

  constructor(cwd: string = process.cwd()) {
    this.projectRoot = ConfigService.findProjectRoot(cwd);
    this.projectConfig = ConfigService.getProjectConfig(this.projectRoot);
  }

  /**
   * Sanitize and resolve a file path relative to the project root
   */
  private sanitizePath(filePath: string): string {
    // Validate input
    if (!filePath || typeof filePath !== 'string') {
      throw new Error('File path must be a non-empty string');
    }

    // Remove any null bytes (security issue)
    if (filePath.includes('\0')) {
      throw new Error('Invalid file path: contains null bytes');
    }

    // Basic path validation
    if (filePath.length > 4096) {
      throw new Error('File path is too long (max 4096 characters)');
    }

    // Check for suspicious patterns
    const suspiciousPatterns = [
      /\.\./,           // Directory traversal
      /^[\/\\]/,        // Absolute paths
      /[<>:"|?*]/,      // Invalid Windows characters
      /\s+$/,           // Trailing whitespace
      /^\s+/,           // Leading whitespace
    ];

    if (suspiciousPatterns.some(pattern => pattern.test(filePath))) {
      throw new Error(`Potentially unsafe file path: ${filePath}`);
    }

    // Resolve the path relative to project root
    const resolvedPath = path.resolve(this.projectRoot, filePath);

    // Ensure the resolved path is within the project root (prevent directory traversal)
    const relativePath = path.relative(this.projectRoot, resolvedPath);
    if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
      throw new Error(`Path traversal detected: ${filePath}`);
    }

    // Check for hidden files/directories (starting with .)
    if (path.basename(resolvedPath).startsWith('.')) {
      // Allow .git, .gitignore, etc. but warn about potentially sensitive files
      const basename = path.basename(resolvedPath);
      if (['.env', '.npmrc', '.gitconfig', 'config.json'].includes(basename)) {
        console.warn(`Accessing potentially sensitive file: ${basename}`);
      }
    }

    return resolvedPath;
  }

  /**
   * Check if a file path matches any of the allowed patterns
   */
  private matchesAllowedPatterns(filePath: string, patterns: string[]): boolean {
    const relativePath = path.relative(this.projectRoot, filePath);

    // Normalize path separators for cross-platform compatibility
    const normalizedPath = relativePath.replace(/\\/g, '/');

    return patterns.some(pattern => {
      // Handle glob patterns
      if (pattern.includes('*') || pattern.includes('?') || pattern.includes('{')) {
        return minimatch(normalizedPath, pattern);
      }
      // Handle exact matches
      return normalizedPath === pattern;
    });
  }

  /**
   * Check if reading a file is allowed
   */
  checkReadPermission(filePath: string): FilePermissionResult {
    try {
      const sanitizedPath = this.sanitizePath(filePath);

      // Check if file exists
      if (!fs.existsSync(sanitizedPath)) {
        return { allowed: false, reason: 'File does not exist' };
      }

      // Get file stats to check permissions and size
      let stats: fs.Stats;
      try {
        stats = fs.statSync(sanitizedPath);
      } catch (error: any) {
        if (error.code === 'EACCES' || error.code === 'EPERM') {
          return { allowed: false, reason: 'Permission denied reading file' };
        }
        return { allowed: false, reason: `Cannot access file: ${error.message || error}` };
      }

      // Check if it's actually a file (not a directory)
      if (!stats.isFile()) {
        return { allowed: false, reason: 'Path is not a file' };
      }

      // Check file size (10MB limit for reading)
      const maxSize = 10 * 1024 * 1024; // 10MB
      if (stats.size > maxSize) {
        return { allowed: false, reason: `File too large (${(stats.size / 1024 / 1024).toFixed(1)}MB, max 10MB)` };
      }

      // Check file permissions (readable)
      try {
        fs.accessSync(sanitizedPath, fs.constants.R_OK);
      } catch (error) {
        return { allowed: false, reason: 'File is not readable' };
      }

      // If deny by default is false, allow everything
      if (!this.projectConfig.denyReadByDefault) {
        return { allowed: true };
      }

      // If deny by default, check if file matches allowed patterns
      if (this.matchesAllowedPatterns(sanitizedPath, this.projectConfig.allowedReadFiles)) {
        return { allowed: true };
      }

      return { allowed: false, reason: 'File not in allowed read patterns' };
    } catch (error) {
      if (error instanceof Error) {
        return { allowed: false, reason: error.message };
      }
      return { allowed: false, reason: 'Unknown error checking read permission' };
    }
  }

  /**
   * Check if writing to a file is allowed
   */
  checkWritePermission(filePath: string): FilePermissionResult {
    try {
      const sanitizedPath = this.sanitizePath(filePath);

      // Check if parent directory exists and is writable
      const parentDir = path.dirname(sanitizedPath);
      if (!fs.existsSync(parentDir)) {
        return { allowed: false, reason: 'Parent directory does not exist' };
      }

      // Check if parent directory is writable
      try {
        fs.accessSync(parentDir, fs.constants.W_OK);
      } catch (error) {
        return { allowed: false, reason: 'Parent directory is not writable' };
      }

      // If file exists, check if it's writable
      if (fs.existsSync(sanitizedPath)) {
        let stats: fs.Stats;
        try {
          stats = fs.statSync(sanitizedPath);
        } catch (error: any) {
          if (error.code === 'EACCES' || error.code === 'EPERM') {
            return { allowed: false, reason: 'Permission denied accessing file' };
          }
          return { allowed: false, reason: `Cannot access file: ${error.message || error}` };
        }

        // Check if it's actually a file (not a directory)
        if (!stats.isFile()) {
          return { allowed: false, reason: 'Path exists but is not a file' };
        }

        // Check file permissions (writable)
        try {
          fs.accessSync(sanitizedPath, fs.constants.W_OK);
        } catch (error) {
          return { allowed: false, reason: 'File exists but is not writable' };
        }
      }

      // Note: Disk space checks could be added here in the future
      // but are not available in standard Node.js fs module

      // If deny by default is false, allow everything
      if (!this.projectConfig.denyWriteByDefault) {
        return { allowed: true };
      }

      // If deny by default, check if file matches allowed patterns
      if (this.matchesAllowedPatterns(sanitizedPath, this.projectConfig.allowedWriteFiles)) {
        return { allowed: true };
      }

      return { allowed: false, reason: 'File not in allowed write patterns' };
    } catch (error) {
      if (error instanceof Error) {
        return { allowed: false, reason: error.message };
      }
      return { allowed: false, reason: 'Unknown error checking write permission' };
    }
  }

  /**
   * Get the project root directory
   */
  getProjectRoot(): string {
    return this.projectRoot;
  }

  /**
   * Get the current project configuration
   */
  getProjectConfig(): ProjectConfig {
    return this.projectConfig;
  }
}
