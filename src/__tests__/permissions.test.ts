import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { PermissionService } from '../services/permissions';
import { ConfigService } from '../services/config';

// Mock fs functions
vi.mock('fs', () => ({
  existsSync: vi.fn(),
  readFileSync: vi.fn(),
}));

// Mock path functions
vi.mock('path', async () => {
  const actual = await vi.importActual('path');
  return {
    ...actual,
    resolve: vi.fn(),
    relative: vi.fn(),
    dirname: vi.fn(),
    join: vi.fn(),
  };
});

// Mock ConfigService
vi.mock('../services/config', () => ({
  ConfigService: {
    findProjectRoot: vi.fn(),
    getProjectConfig: vi.fn(),
  },
}));

// Mock minimatch
vi.mock('minimatch', () => ({
  default: vi.fn(),
}));

describe('PermissionService', () => {
  let permissionService: PermissionService;
  const mockProjectRoot = '/mock/project';

  beforeEach(() => {
    vi.clearAllMocks();

    // Mock fs.existsSync to return true by default
    vi.mocked(fs.existsSync).mockReturnValue(true);

    // Mock ConfigService
    vi.mocked(ConfigService.findProjectRoot).mockReturnValue(mockProjectRoot);
    vi.mocked(ConfigService.getProjectConfig).mockReturnValue({
      denyReadByDefault: true,
      allowedReadFiles: [],
      denyWriteByDefault: true,
      allowedWriteFiles: [],
    });

    // Mock path functions
    vi.mocked(path.resolve).mockImplementation((...args) => args.join('/'));
    vi.mocked(path.relative).mockReturnValue('relative/path');
    vi.mocked(path.dirname).mockReturnValue('/mock');
    vi.mocked(path.join).mockImplementation((...args) => args.join('/'));

    // Mock minimatch to return false by default
    const minimatch = (await import('minimatch')).default;
    vi.mocked(minimatch).mockReturnValue(false);

    // Create service instance
    permissionService = new PermissionService(mockProjectRoot);
  });

  describe('checkReadPermission', () => {
    it('should deny access by default when denyReadByDefault is true', () => {
      const result = permissionService.checkReadPermission('some-file.js');

      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('not in allowed read patterns');
    });

    it('should allow access when file matches allowed pattern', () => {
      // Mock ConfigService to return permissive config
      vi.mocked(ConfigService.getProjectConfig).mockReturnValue({
        denyReadByDefault: true,
        allowedReadFiles: ['*.js'],
        denyWriteByDefault: true,
        allowedWriteFiles: [],
      });

      // Mock minimatch to return true for this test
      const { minimatch } = require('minimatch');
      vi.mocked(minimatch).mockReturnValue(true);

      // Re-create service with new config
      permissionService = new PermissionService(mockProjectRoot);

      const result = permissionService.checkReadPermission('test.js');

      expect(result.allowed).toBe(true);
    });

    it('should allow all access when denyReadByDefault is false', () => {
      // Mock ConfigService to return permissive config
      vi.mocked(ConfigService.getProjectConfig).mockReturnValue({
        denyReadByDefault: false,
        allowedReadFiles: [],
        denyWriteByDefault: true,
        allowedWriteFiles: [],
      });

      // Re-create service with new config
      permissionService = new PermissionService(mockProjectRoot);

      const result = permissionService.checkReadPermission('any-file.txt');

      expect(result.allowed).toBe(true);
    });
  });

  describe('checkWritePermission', () => {
    it('should deny write access by default when denyWriteByDefault is true', () => {
      const result = permissionService.checkWritePermission('some-file.js');

      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('not in allowed write patterns');
    });

    it('should allow write access when file matches allowed pattern', () => {
      // Mock ConfigService to return permissive config
      vi.mocked(ConfigService.getProjectConfig).mockReturnValue({
        denyReadByDefault: true,
        allowedReadFiles: [],
        denyWriteByDefault: true,
        allowedWriteFiles: ['src/**/*'],
      });

      // Mock minimatch to return true for this test
      const { minimatch } = require('minimatch');
      vi.mocked(minimatch).mockReturnValue(true);

      // Re-create service with new config
      permissionService = new PermissionService(mockProjectRoot);

      const result = permissionService.checkWritePermission('src/component.js');

      expect(result.allowed).toBe(true);
    });
  });

  describe('path sanitization', () => {
    it('should prevent directory traversal attacks', () => {
      // Mock path.relative to return a path that contains '..'
      vi.mocked(path.relative).mockReturnValue('../etc/passwd');

      expect(() => {
        permissionService.checkReadPermission('../../../etc/passwd');
      }).toThrow('Path traversal detected');
    });
  });
});
