// utils.js - Shared utility functions for Amazon S&S extension

/**
 * Find elements by their text content
 * @param {Element} root - Root element to search in
 * @param {string} text - Text to search for
 * @param {string[]} tags - HTML tags to search within
 * @returns {Element[]} Array of matching elements
 */
const byText = (root, text, tags = ['a','button','span','div','input','label']) => {
  const t = text.toLowerCase();
  const out = [];
  tags.forEach(tag => {
    root.querySelectorAll(tag).forEach(el => {
      const v = (el.innerText || el.value || '').trim().toLowerCase();
      if (v && v.includes(t)) out.push(el);
    });
  });
  return out;
};

/**
 * Check if an element is visible on the page
 * @param {Element} el - Element to check
 * @returns {boolean} True if element is visible
 */
const visible = (el) => {
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
};

/**
 * Remove duplicate items from array
 * @param {Array} arr - Array to deduplicate
 * @returns {Array} Array with unique items
 */
const uniq = (arr) => [...new Set(arr)];

/**
 * Sleep for specified milliseconds
 * @param {number} ms - Milliseconds to sleep
 * @returns {Promise} Promise that resolves after the sleep
 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/**
 * Click element by text content with retry logic
 * @param {string[]} labels - Array of text labels to look for
 * @param {boolean} exact - Whether to match exact text or partial
 * @param {number} timeout - Maximum time to wait in milliseconds
 * @returns {Promise<boolean>} True if element was clicked
 */
async function clickByAnyText(labels, exact = false, timeout = 12000) {
  const tStart = performance.now();
  while (performance.now() - tStart < timeout) {
    for (const label of labels) {
      const t = label.toLowerCase();
      const candidates = byText(document, label, ['button', 'a', 'input', 'span', 'div', 'label']);

      // Filter for visible and clickable elements
      const clickableElements = candidates.filter(el => {
        if (!visible(el)) return false;

        // Check if element is clickable - include Amazon's specific patterns
        const isClickable = el.tagName === 'BUTTON' ||
                           el.tagName === 'A' ||
                           (el.tagName === 'INPUT' && (el.type === 'submit' || el.type === 'button')) ||
                           el.tagName === 'LABEL' ||
                           el.onclick ||
                           el.getAttribute('role') === 'button' ||
                           el.closest('button') ||
                           // Amazon-specific patterns
                           (el.tagName === 'INPUT' && el.classList.contains('a-button-input')) ||
                           el.getAttribute('data-csa-c-type') === 'button' ||
                           el.classList.contains('a-button');

        if (!isClickable) return false;

        const v = (el.innerText || el.value || el.textContent || '').trim().toLowerCase();
        return exact ? v === t : v.includes(t);
      });

      if (clickableElements.length > 0) {
        console.log(`SNS Utils: Clicking element with text "${label}"`);
        clickableElements[0].click();
        return true;
      }
    }
    await sleep(500);
  }
  return false;
}
