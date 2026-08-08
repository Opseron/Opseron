/**
 * Command Registry — collects commands from all modules for the command palette (R10).
 */

export interface PlatformCommand {
  id: string;
  label: string;
  href: string;
  icon?: string;
  keywords: string[];
  module?: string;
}

const _commands: PlatformCommand[] = [];

export const commandRegistry = {
  register(commands: PlatformCommand[], module?: string) {
    for (const cmd of commands) {
      if (!_commands.find((c) => c.id === cmd.id)) {
        _commands.push({ ...cmd, module: module ?? cmd.module });
      }
    }
  },

  search(query: string): PlatformCommand[] {
    const q = query.toLowerCase().trim();
    if (!q) return _commands.slice(0, 20);
    return _commands
      .filter((cmd) => {
        const labelMatch = cmd.label.toLowerCase().includes(q);
        const keywordMatch = cmd.keywords.some((kw) => kw.includes(q));
        return labelMatch || keywordMatch;
      })
      .slice(0, 20);
  },

  getAll(): PlatformCommand[] {
    return [..._commands];
  },
};
