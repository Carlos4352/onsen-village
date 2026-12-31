import type { Browser, BrowserContext, BrowserContextOptions, LaunchOptions, Page } from '@playwright/test';

export function checkOptions(args: string[], env: NodeJS.ProcessEnv): void;
export function assertBrowserIsolation(): void;
export function browserOptions(): LaunchOptions;
export function protectContext(context: BrowserContext): Promise<void>;
export function launchBrowser(extraArgs?: string[]): Promise<Browser>;
export function guardedPage(browser: Browser, options?: BrowserContextOptions): Promise<Page>;
