import { describe, expect, it } from 'vitest';
import {
  classifyNavigationTarget,
  parseShopifyAdminUrl,
} from '../src/shared/policy';

const current = 'https://admin.shopify.com/store/demo-shop/products';

describe('parseShopifyAdminUrl', () => {
  it('parses a supported store URL', () => {
    expect(parseShopifyAdminUrl(current)).toEqual({
      storeId: 'demo-shop',
      path: '/products',
    });
  });

  it.each([
    'https://example.com/store/demo-shop/products',
    'https://admin.shopify.com/admin',
    'not a url',
  ])('rejects unsupported URL %s', (url) => {
    expect(parseShopifyAdminUrl(url)).toBeNull();
  });
});

describe('classifyNavigationTarget', () => {
  it.each([
    ['/store/demo-shop', 'Home', 'home'],
    ['/store/demo-shop/orders', 'Orders', 'orders'],
    ['/store/demo-shop/products', 'Products', 'products'],
    ['/store/demo-shop/customers', 'Customers', 'customers'],
    ['/store/demo-shop/analytics', 'Analytics', 'analytics'],
    ['/store/demo-shop/content', 'Content', 'content'],
    ['/store/demo-shop/marketing', 'Marketing', 'marketing'],
    ['/store/demo-shop/discounts', 'Discounts', 'discounts'],
    ['/store/demo-shop/finance', 'Finance', 'finance'],
    ['/store/demo-shop/themes', 'Cửa hàng trực tuyến', 'online-store'],
  ])('allows explicit safe route %s', (href, label, routeKey) => {
    expect(classifyNavigationTarget(current, href, label)).toMatchObject({
      label,
      routeKey,
    });
  });

  it('allows a localized or unknown label only when the route is safe', () => {
    expect(
      classifyNavigationTarget(current, '/store/demo-shop/analytics', 'Phân tích',),
    ).toMatchObject({ routeKey: 'analytics' });
    expect(
      classifyNavigationTarget(current, '/store/demo-shop/mystery', 'Helpful page'),
    ).toBeNull();
  });

  it.each([
    ['/store/other-shop/products', 'Products'],
    ['https://example.com/store/demo-shop/products', 'Products'],
    ['/store/demo-shop/settings/billing', 'Billing'],
    ['/store/demo-shop/settings/payments', 'Payments'],
    ['/store/demo-shop/settings/checkout', 'Checkout'],
    ['/store/demo-shop/settings/plan', 'Plan'],
    ['/store/demo-shop/settings/users', 'Users'],
    ['/store/demo-shop/apps', 'Apps'],
    ['/store/demo-shop/settings/domains', 'Domains'],
    ['/store/demo-shop/products', 'Delete product'],
    ['/store/demo-shop/orders', 'Buy now'],
    ['/store/demo-shop/analytics', 'Save report'],
    ['/store/demo-shop/products/subscriptions', 'Abonnements'],
    ['/store/demo-shop/products/purchases', 'Achats'],
    ['/store/demo-shop/products/upgrades', 'Mises à niveau'],
    ['/store/demo-shop/products/create', 'Créer'],
    ['/store/demo-shop/orders/delete', 'Supprimer'],
    ['/store/demo-shop/products/unknown-read-page', 'Trang không xác định'],
  ])('denies unsafe target %s (%s)', (href, label) => {
    expect(classifyNavigationTarget(current, href, label)).toBeNull();
  });
});
