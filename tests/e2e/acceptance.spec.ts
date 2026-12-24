import { test, expect } from '@playwright/test';

test.describe('EventPass QR — Smoke & Responsive Verification', () => {
  test('renders application without console errors on desktop and mobile', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      errors.push(err.message);
    });

    await page.goto('/');
    await expect(page.locator('#root')).toBeVisible();
    // Either LoginPage or SupabaseConfigBanner should be visible
    await expect(page.locator('h1')).toBeVisible();

    expect(errors).toEqual([]);
  });
});
