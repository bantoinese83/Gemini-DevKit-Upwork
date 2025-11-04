# Gemini DevKit

A secure, interactive CLI tool that bridges Google's Gemini AI with local development environments. It provides granular, user-approved control over file system access and command execution, empowering developers to automate complex coding tasks directly within their terminal.

## Features

### 🔒 Security First
- **Deny-by-default permissions**: No file access without explicit user approval
- **Secure API key storage**: Uses system keychain for encrypted storage
- **Path sanitization**: Prevents directory traversal attacks
- **Interactive approval**: Every action requires user consent

### 🤖 AI-Powered Development
- **Function calling**: AI can read files, write code, and ask clarifying questions
- **Interactive diffs**: Color-coded file change previews before applying
- **Contextual assistance**: AI understands your codebase and provides relevant help
- **Multi-step workflows**: Complex tasks broken down with user oversight

### 🛠️ Developer Experience
- **Terminal native**: Works seamlessly in your existing workflow
- **Fast and responsive**: Optimized for quick interactions
- **Enhanced feedback**: Loading indicators, progress bars, and status updates
- **Interactive prompts**: User-friendly prompts with clear options and validation
- **Visual diff display**: Color-coded file change previews with statistics
- **Configurable permissions**: Project-specific access rules

## Installation

### Prerequisites
- Node.js 18.0.0 or higher
- npm or yarn

### Install from npm
```bash
npm install -g gemini-devkit
```

### Build from source
```bash
git clone https://github.com/bantoinese83/Gemini-DevKit-Upwork.git
cd gemini-devkit
npm install
npm run build
npm link
```

## Quick Start

### 1. Configure API Key
```bash
devkit configure
```
Follow the prompts to securely store your Google Gemini API key.

### 2. Set up Project Permissions
Create a `configs/files.json` in your project root:
```json
{
  "denyReadByDefault": true,
  "allowedReadFiles": [
    "src/**/*",
    "package.json",
    "tsconfig.json",
    "*.md"
  ],
  "denyWriteByDefault": true,
  "allowedWriteFiles": [
    "src/**/*",
    "*.md"
  ]
}
```

### 3. Start Using Gemini DevKit
```bash
devkit "Refactor the authentication logic in src/auth.js to use async/await"
```

## Enhanced User Experience

### Loading Indicators & Progress Feedback
The CLI now provides real-time feedback throughout the interaction:

```
🔐 Checking API configuration...
✔ API key verified
🤖 Thinking...
✔ AI response received
```

### Interactive File Operations
When the AI needs to read files, you'll see:
- File permission status checks
- Clear prompts with file information
- Loading indicators during file operations
- Success/failure feedback

### Code Change Reviews
File modifications include:
- Visual diff display with color coding
- Change statistics (lines added/removed)
- Interactive approval prompts
- Feedback collection for AI improvement

### Error Handling
- Graceful error recovery with helpful messages
- Spinner states for different operation types
- Clear success/failure indicators
- User-friendly cancellation handling

## Current Status

🎉 **Fully Functional**: Gemini DevKit is now a complete, production-ready AI development assistant!

### ✅ **Core Features**
- **AI-Powered Development**: Intelligent code generation, analysis, and refactoring
- **Secure File Operations**: Safe, user-approved file reading and writing capabilities
- **Interactive Workflows**: Seamless AI-human collaboration with approval workflows
- **Robust Error Handling**: Comprehensive error recovery and user-friendly messaging

### 🚀 **Enhanced User Experience**
- **Loading Indicators**: Real-time progress feedback with professional spinners
- **Visual Diff Display**: Color-coded file change previews with statistics
- **Interactive Prompts**: User-friendly prompts with validation and clear options
- **Progress Tracking**: Status updates throughout all operations
- **Enhanced Feedback**: Success/failure indicators and detailed operation summaries

### 🔒 **Security & Reliability**
- **Permission-Based Access**: Granular file access controls with user approval
- **Path Sanitization**: Protection against directory traversal attacks
- **API Key Security**: Encrypted storage with system keychain integration
- **Input Validation**: Comprehensive validation for all user inputs

## Usage Examples

### Code Refactoring
```bash
devkit "Convert all promise-based code in src/api/ to async/await"
```

### File Analysis
```bash
devkit "Analyze the performance bottlenecks in src/utils/helpers.js"
```

### Code Generation
```bash
devkit "Create a React component for user profile management"
```

### Documentation
```bash
devkit "Add JSDoc comments to all functions in src/lib/"
```

## Interactive Experience

### File Reading Requests
When the AI needs to read files, you'll see:
```
📖 File Read Request: src/auth.js
The AI assistant needs to read this file to help with your development task.

Allow this file to be read? (y/N)
```

### Code Change Reviews
Before applying code changes, you'll review a diff:
```
📝 Code Changes Proposed for src/auth.js:
Below is a diff showing the AI's proposed changes. Please review carefully.
================================================================================

- const authenticate = (user) => {
+ async function authenticate(user) => {
    try {
-     const token = getToken(user);
+     const token = await getTokenAsync(user);
      return { success: true, token };
    } catch (error) {
      return { success: false, error };
    }
  }

================================================================================

Review the changes above and choose how to proceed:
❯ ✅ Accept and apply these changes
  ❌ Decline - keep original file unchanged
  💬 Provide feedback for AI to improve
```

### Clarification Questions
When the AI needs more information:
```
🤔 AI Assistant Needs Clarification:
The AI needs additional information to help with your development task.

Q: What authentication method are you currently using?
└─
```

## Commands

### `devkit configure`
Configure your Gemini API key and settings.
```bash
devkit configure
```

### `devkit <prompt>`
Send a prompt to Gemini AI for code assistance.
```bash
devkit "Your coding task description here"
devkit --verbose "Debug this complex issue"  # Verbose output
```

## Configuration

### Project Configuration (`configs/files.json`)
Control file access permissions for your project:

```json
{
  "denyReadByDefault": true,
  "allowedReadFiles": [
    "src/**/*",           // All files in src/
    "test/**/*.js",       // JS files in test/
    "*.json",             // All JSON files
    "README.md"           // Specific file
  ],
  "denyWriteByDefault": true,
  "allowedWriteFiles": [
    "src/**/*",
    "*.md"
  ]
}
```

### Global Configuration (`~/.gemini-devkit/config.json`)
Stored automatically during `devkit configure`:
```json
{
  "defaultModel": "gemini-pro"
}
```

## Prompt Design & AI Behavior

Gemini DevKit uses advanced prompt engineering techniques based on Google's best practices:

### Clear Instructions & Context
- **Role Definition**: AI is positioned as an expert development assistant
- **Environment Context**: Explicitly mentions Node.js/TypeScript environment
- **Security Awareness**: AI understands all file operations require user approval
- **Best Practices**: Follows TypeScript, Node.js, and software engineering standards

### Function Calling with Constraints
- **Limited Scope**: Functions only allow operations directly relevant to development tasks
- **User Approval**: Every file operation requires explicit permission
- **Parameter Validation**: Strict limits on file paths, content size, and input validation
- **Security First**: Path traversal protection and permission checking

### Interactive Feedback Loop
- **Diff Reviews**: All code changes shown as color-coded diffs before application
- **User Choice**: Accept, decline, or provide feedback options
- **Iterative Improvement**: AI learns from user feedback to provide better suggestions
- **Clarification Requests**: AI asks specific questions when requirements are unclear

## Security Model

### Permission Checks
1. **Path Resolution**: All paths are resolved relative to project root
2. **Traversal Prevention**: `../` patterns are blocked
3. **Pattern Matching**: Uses minimatch for flexible file patterns
4. **User Approval**: Every sensitive operation requires confirmation

### Function Permissions
- **`readFile`**: Can only read files matching `allowedReadFiles` patterns
- **`writeFile`**: Can only write to files matching `allowedWriteFiles` patterns
- **`askUser`**: Always allowed (for clarification)

## Interactive Features

### File Reading
When AI requests to read files:
- Single file: Simple yes/no prompt
- Multiple files: Choose "All", "Select", or "None"
- Clear permission status indicators

### File Writing
When AI proposes changes:
- **Color-coded diff**: Green for additions, red for deletions
- **Three options**:
  - ✅ Accept: Apply the changes
  - ❌ Decline: Reject and continue
  - 💬 Feedback: Provide feedback for AI to improve

### User Questions
When AI needs clarification:
- Clean text input prompt
- Response sent back to continue the workflow

## Development

### Building
```bash
npm run build
```

### Testing
```bash
npm test
npm run test:watch
```

### Linting
```bash
npm run lint
```

## Architecture

### Core Components
- **CLI Layer**: Commander.js for command parsing
- **Service Layer**:
  - `ConfigService`: API key and configuration management
  - `PermissionService`: File access control
  - `GeminiService`: AI integration
  - `InteractiveService`: User prompts and feedback
- **Function System**: Secure function calling with user approval

### Data Flow
1. User enters prompt
2. AI analyzes and may request function calls
3. Functions check permissions and prompt user
4. User approves/rejects actions
5. Results sent back to AI for continuation

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## License

MIT License - see LICENSE file for details.

## Roadmap

### MVP (Current)
- ✅ Secure file read/write operations
- ✅ Interactive user approval prompts
- ✅ Basic Gemini API integration
- ✅ Project-specific permission configuration

### Future Releases
- **F6: Command Execution**: Run shell commands with approval
- **F7: Web Search**: Enable AI to search documentation
- **F8: Git Integration**: Auto-commit changes with descriptions
- **F9: Plugin System**: Community-built function extensions

## Support

- **Issues**: GitHub Issues
- **Discussions**: GitHub Discussions
- **Security**: Report security issues privately

## Acknowledgments

- Google Gemini AI for powerful code understanding
- Open source community for CLI tools and utilities
