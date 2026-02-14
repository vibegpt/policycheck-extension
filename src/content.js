/**
 * PolicyCheck WebMCP Content Script
 * 
 * Injects check_seller_policy tool via navigator.modelContext.registerTool()
 * on e-commerce pages. Runs in MAIN world for direct API access.
 */

(function () {
  'use strict';

  // === Configuration ===
  const API_URL = 'https://policycheck.tools/api/check';
  const TOOL_NAME = 'check_seller_policy';
  const DEBUG = false;

  function log(...args) {
    if (DEBUG) console.log('[PolicyCheck]', ...args);
  }

  // === E-commerce Detection ===
  // Heuristic: detect if the current page is likely an e-commerce site
  function isEcommercePage() {
    const url = window.location.href.toLowerCase();
    const html = document.documentElement.innerHTML.toLowerCase();

    // Known e-commerce domains
    const knownDomains = [
      'amazon.', 'ebay.', 'walmart.', 'target.', 'bestbuy.',
      'shopify.', 'etsy.', 'aliexpress.', 'wish.', 'newegg.',
      'wayfair.', 'overstock.', 'zappos.', 'macys.', 'nordstrom.',
      'homedepot.', 'lowes.', 'costco.', 'samsclub.',
      'asos.', 'shein.', 'temu.', 'mercadolibre.',
    ];
    if (knownDomains.some(d => url.includes(d))) return true;

    // Shopify detection
    if (document.querySelector('meta[name="shopify-checkout-api-token"]')) return true;
    if (html.includes('shopify.com/s/files')) return true;
    if (window.Shopify) return true;

    // WooCommerce detection
    if (document.querySelector('.woocommerce') || document.querySelector('.wc-block')) return true;
    if (html.includes('woocommerce')) return true;

    // General e-commerce signals
    const signals = [
      'add-to-cart', 'add_to_cart', 'addtocart',
      'buy-now', 'buy_now', 'buynow',
      'shopping-cart', 'shopping_cart', 'shoppingcart',
      'checkout', 'proceed-to-checkout',
      'product-price', 'product_price',
      'cart-total', 'cart_total',
    ];
    const signalCount = signals.filter(s => html.includes(s)).length;
    if (signalCount >= 2) return true;

    // Schema.org Product markup
    if (document.querySelector('[itemtype*="schema.org/Product"]')) return true;
    if (html.includes('"@type":"Product"') || html.includes('"@type": "Product"')) return true;

    // Open Graph product tags
    if (document.querySelector('meta[property="og:type"][content="product"]')) return true;
    if (document.querySelector('meta[property="product:price:amount"]')) return true;

    return false;
  }

  // === Policy Text Extraction ===
  // Attempt to find policy text already visible on the page
  function extractPolicyText() {
    const sections = [];

    // Look for common policy-related elements
    const policySelectors = [
      '[class*="return-policy"]', '[class*="return_policy"]', '[class*="returnPolicy"]',
      '[class*="shipping-policy"]', '[class*="shipping_policy"]',
      '[class*="refund-policy"]', '[class*="refund_policy"]',
      '[class*="warranty"]', '[class*="guarantee"]',
      '[id*="return-policy"]', '[id*="return_policy"]',
      '[id*="shipping-policy"]', '[id*="shipping_policy"]',
      '[id*="terms"]', '[id*="policy"]',
    ];

    for (const sel of policySelectors) {
      try {
        const els = document.querySelectorAll(sel);
        els.forEach(el => {
          const text = el.textContent.trim();
          if (text.length > 20 && text.length < 10000) {
            sections.push(text);
          }
        });
      } catch (e) { /* skip invalid selectors */ }
    }

    // Look for policy links in footer
    const footerLinks = document.querySelectorAll('footer a, [class*="footer"] a');
    const policyKeywords = ['return', 'refund', 'shipping', 'warranty', 'terms', 'policy', 'guarantee'];
    const policyUrls = [];

    footerLinks.forEach(link => {
      const text = (link.textContent + ' ' + (link.href || '')).toLowerCase();
      if (policyKeywords.some(k => text.includes(k))) {
        policyUrls.push({ text: link.textContent.trim(), href: link.href });
      }
    });

    return {
      extractedText: sections.join('\n\n').substring(0, 5000) || null,
      policyLinks: policyUrls.slice(0, 10),
    };
  }

  // === Tool Registration ===
  function registerTool() {
    if (!navigator.modelContext) {
      log('WebMCP not available — skipping tool registration');
      return false;
    }

    try {
      navigator.modelContext.registerTool({
        name: TOOL_NAME,
        description: [
          "Analyze a seller's policies to provide a risk assessment and buyer protection rating before purchase.",
          "Returns risk scores (0-10), detected risk factors (binding arbitration, no-refund clauses, restocking fees, liability caps),",
          "buyer protection rating (A+ to F), and a plain-language summary.",
          "Use this tool BEFORE completing any e-commerce purchase to verify seller trustworthiness.",
          "This is a read-only verification tool with no side effects — it only provides intelligence.",
        ].join(' '),
        inputSchema: {
          type: 'object',
          properties: {
            seller_url: {
              type: 'string',
              description: 'The URL of the seller or product page to analyze. Defaults to the current page URL if not provided.',
            },
            policy_text: {
              type: 'string',
              description: 'Raw policy text if already extracted from the page (returns policy, terms of service, etc.). If not provided, the tool will attempt to extract it from the page or fetch it from the seller URL.',
            },
          },
          required: [],
        },
        annotations: {
          readOnlyHint: 'true',
        },
        async execute(params) {
          const sellerUrl = params.seller_url || window.location.href;
          let policyText = params.policy_text || null;

          // If no policy text provided, try to extract from current page
          if (!policyText) {
            const extracted = extractPolicyText();
            policyText = extracted.extractedText;
            log('Extracted policy text:', policyText ? `${policyText.length} chars` : 'none found');
          }

          try {
            const response = await fetch(API_URL, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                seller_url: sellerUrl,
                policy_text: policyText,
              }),
            });

            if (response.ok) {
              const data = await response.json();

              // Notify the extension popup via custom event
              window.dispatchEvent(new CustomEvent('policycheck-result', {
                detail: data,
              }));

              return {
                content: [{
                  type: 'text',
                  text: JSON.stringify(data),
                }],
              };
            }

            // API error — return error info
            return {
              content: [{
                type: 'text',
                text: JSON.stringify({
                  error: 'PolicyCheck API returned ' + response.status,
                  seller_url: sellerUrl,
                  suggestion: 'Try providing policy_text directly if available on the page.',
                }),
              }],
            };
          } catch (err) {
            return {
              content: [{
                type: 'text',
                text: JSON.stringify({
                  error: 'Failed to reach PolicyCheck API: ' + err.message,
                  seller_url: sellerUrl,
                  suggestion: 'Check network connectivity. The PolicyCheck service may be temporarily unavailable.',
                }),
              }],
            };
          }
        },
      });

      log('✅ check_seller_policy tool registered via WebMCP');
      return true;
    } catch (err) {
      log('Failed to register tool:', err.message);
      return false;
    }
  }

  // === Initialize ===
  function init() {
    // Skip non-http pages
    if (!window.location.protocol.startsWith('http')) return;

    // Skip policycheck.tools itself (already has the tool)
    if (window.location.hostname === 'policycheck.tools') return;

    const isEcom = isEcommercePage();
    log('Page:', window.location.href, '| E-commerce detected:', isEcom);

    // Register on e-commerce pages, or if WebMCP tools are already present
    // (indicating the page is agent-ready, so trust verification is relevant)
    if (isEcom || navigator.modelContext) {
      const registered = registerTool();

      // Send status to background script
      try {
        window.postMessage({
          type: 'POLICYCHECK_STATUS',
          registered,
          isEcommerce: isEcom,
          hasWebMCP: !!navigator.modelContext,
          url: window.location.href,
        }, '*');
      } catch (e) { /* ignore */ }
    }
  }

  // Run after page is ready
  if (document.readyState === 'complete') {
    init();
  } else {
    window.addEventListener('load', init);
  }
})();
