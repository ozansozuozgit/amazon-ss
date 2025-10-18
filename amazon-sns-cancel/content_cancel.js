// content_cancel.js - Automated cancellation flow for Amazon S&S edit pages

async function run() {
  try {
    const st = await chrome.runtime.sendMessage({ type: 'sns:getState' });
    if (!st?.sns_active) {
      console.log('SNS Cancel: Not active, skipping');
      return;
    }

    console.log('SNS Cancel: Starting cancellation process on', location.href);

    // Check if this is an edit/cancel page OR a confirmation page
    const isEditPage = /subscribe|auto-deliver|edit/i.test(location.href);
    const isConfirmationPage = /cancellation|confirmed|success|thank|complete/i.test(location.href) ||
                              document.body.textContent.toLowerCase().includes('cancellation confirmed') ||
                              document.body.textContent.toLowerCase().includes('successfully cancelled') ||
                              document.body.textContent.toLowerCase().includes('has been cancelled') ||
                              document.body.textContent.toLowerCase().includes('subscription cancelled') ||
                              // Check for Amazon-specific confirmation elements
                              document.querySelector('[data-csa-c-content-id*="confirmation"]') ||
                              document.querySelector('.a-alert-success') ||
                              document.querySelector('.a-box.success');

    if (!isEditPage && !isConfirmationPage) {
      console.log('SNS Cancel: URL does not match expected pattern');
      return;
    }

    console.log('SNS Cancel: Detected page type:', isEditPage ? 'edit/cancel' : 'confirmation');

    // If this is a confirmation page, just wait and advance to next item
    if (isConfirmationPage) {
      console.log('SNS Cancel: Confirmation page detected, waiting before advancing...');

      // Wait a bit more to ensure the page is fully loaded
      await sleep(3000);

      // Double-check that we're still on a confirmation page
      const stillConfirmation = /cancellation|confirmed|success|thank|complete/i.test(location.href) ||
                               document.body.textContent.toLowerCase().includes('cancellation confirmed') ||
                               document.body.textContent.toLowerCase().includes('successfully cancelled');

      if (stillConfirmation) {
        // Tell background to advance to next URL
        await chrome.runtime.sendMessage({ type: 'sns:advance' });
        console.log('SNS Cancel: Advanced to next item from confirmation page');
      } else {
        console.log('SNS Cancel: Confirmation page detection uncertain, advancing anyway...');
        await chrome.runtime.sendMessage({ type: 'sns:advance' });
      }

      // Set a timeout to stop the process if it doesn't advance properly
      setTimeout(async () => {
        const currentState = await chrome.runtime.sendMessage({ type: 'sns:getState' });
        if (currentState?.sns_active) {
          console.log('SNS Cancel: Process may be stuck, stopping...');
          await chrome.runtime.sendMessage({ type: 'sns:stop' });
        }
      }, 30000); // Stop after 30 seconds if still active

      return;
    }

    // 1) Find and click cancel button - look for Amazon-specific patterns
    await sleep(1500);
    console.log('SNS Cancel: Looking for cancel button...');

    let cancelClicked = false;

    // First, try to find Amazon's specific cancel button patterns
    const amazonCancelSelectors = [
      // Amazon's specific data attribute pattern
      '[data-csa-c-content-id="confirm-cancel"]',
      // Amazon button input pattern
      'input.a-button-input[type="submit"]',
      // Generic cancel button selectors
      'button[class*="cancel"]',
      'a[class*="cancel"]',
      '[role="button"][class*="cancel"]'
    ];

    for (const selector of amazonCancelSelectors) {
      const elements = document.querySelectorAll(selector);
      console.log(`SNS Cancel: Found ${elements.length} elements for selector "${selector}"`);

      const visibleElements = Array.from(elements).filter(el => visible(el));
      console.log(`SNS Cancel: ${visibleElements.length} visible elements for "${selector}"`);

      if (visibleElements.length > 0) {
        visibleElements[0].click();
        cancelClicked = true;
        console.log(`SNS Cancel: Clicked Amazon cancel button using selector: "${selector}"`);
        break;
      }
    }

    // If Amazon-specific selectors didn't work, try text-based approach
    if (!cancelClicked) {
      console.log('SNS Cancel: Amazon-specific selectors failed, trying text-based approach...');
      const cancelButtons = [
        'Cancel subscription',
        'Cancel this subscription',
        'End this subscription',
        'Cancel auto-delivery'
      ];

      for (const cancelText of cancelButtons) {
        const elements = byText(document, cancelText, ['button', 'a', 'input', 'span']);
        console.log(`SNS Cancel: Found ${elements.length} elements for "${cancelText}"`);

        // Filter for visible elements and buttons/links
        const visibleCancelElements = elements.filter(el =>
          visible(el) &&
          (el.tagName === 'BUTTON' || el.tagName === 'A' ||
           (el.tagName === 'INPUT' && el.type === 'submit') ||
           el.closest('button') || el.getAttribute('role') === 'button')
        );

        console.log(`SNS Cancel: ${visibleCancelElements.length} visible cancel elements for "${cancelText}"`);

        if (visibleCancelElements.length > 0) {
          // Click the first visible cancel element
          visibleCancelElements[0].click();
          cancelClicked = true;
          console.log(`SNS Cancel: Clicked cancel element: "${cancelText}"`);
          break;
        }
      }
    }

    if (!cancelClicked) {
      console.log('SNS Cancel: Could not find cancel button, trying final fallback...');
      // Final fallback to the original method
      cancelClicked = await clickByAnyText([
        'Cancel subscription',
        'Cancel this subscription',
        'End this subscription',
        'Cancel auto-delivery',
        'Cancel',
        'Unsubscribe'
      ], false, 5000);
    }

    // If all else fails, try to find any clickable elements that look like cancel buttons
    if (!cancelClicked) {
      console.log('SNS Cancel: All detection methods failed, trying attribute-based detection...');

      // Look for elements with cancel-related attributes
      const attributeSelectors = [
        '[data-csa-c-content-id="confirm-cancel"]',
        'input[data-csa-c-slot-id="cancel-subs-modal"]',
        'input.a-button-input[type="submit"]',
        '[aria-labelledby*="cancel"]',
        '[aria-describedby*="cancel"]'
      ];

      for (const selector of attributeSelectors) {
        const elements = document.querySelectorAll(selector);
        const visibleElements = Array.from(elements).filter(el => visible(el));

        console.log(`SNS Cancel: Found ${visibleElements.length} elements for attribute selector "${selector}"`);

        if (visibleElements.length > 0) {
          visibleElements[0].click();
          cancelClicked = true;
          console.log(`SNS Cancel: Clicked cancel button using attribute selector: "${selector}"`);
          break;
        }
      }
    }

    // Last resort: try to find any button in cancel/confirmation dialogs
    if (!cancelClicked) {
      console.log('SNS Cancel: Trying last resort button detection...');

      // Look for buttons in modal dialogs or sections that might contain cancel buttons
      const potentialContainers = [
        '[role="dialog"]',
        '.modal',
        '.popup',
        '.a-modal',
        '[class*="modal"]',
        '[class*="dialog"]',
        '[class*="popup"]',
        '.a-section',
        '.a-box'
      ];

      for (const containerSelector of potentialContainers) {
        const containers = document.querySelectorAll(containerSelector);
        console.log(`SNS Cancel: Checking ${containers.length} containers for selector "${containerSelector}"`);

        for (const container of containers) {
          const buttons = container.querySelectorAll('button, input[type="submit"], input.a-button-input, [role="button"]');
          const visibleButtons = Array.from(buttons).filter(el => visible(el));

          console.log(`SNS Cancel: Found ${visibleButtons.length} visible buttons in container`);

          if (visibleButtons.length > 0) {
            // Try to identify which button might be the cancel button
            // Usually it's the first button or the one with destructive styling
            const cancelButton = visibleButtons.find(el =>
              el.textContent?.toLowerCase().includes('cancel') ||
              el.value?.toLowerCase().includes('cancel') ||
              el.classList.contains('a-button-destructive') ||
              el.classList.contains('danger') ||
              el.getAttribute('data-csa-c-content-id')?.includes('cancel')
            ) || visibleButtons[0]; // Fallback to first button

            cancelButton.click();
            cancelClicked = true;
            console.log(`SNS Cancel: Clicked last resort cancel button in ${containerSelector}`);
            break;
          }
        }
        if (cancelClicked) break;
      }
    }

    if (!cancelClicked) {
      console.log('SNS Cancel: Failed to find and click cancel button');
      return;
    }

    console.log('SNS Cancel: Cancel button clicked, waiting for next step...');
    await sleep(2000);

    // 2) Select cancellation reason
    console.log('SNS Cancel: Looking for reason selection...');
    const reason = st.sns_reason || "I don't want this item anymore";

    const reasonOptions = [
      reason,
      "I don't want this item anymore",
      'I don’t want this item anymore',
      'Price is too high',
      'Other',
      'No longer need',
      'Changed my mind'
    ];

    let reasonClicked = false;
    for (const reasonText of reasonOptions) {
      const elements = byText(document, reasonText, ['input', 'label', 'span', 'div']);
      const visibleReasonElements = elements.filter(el => visible(el));

      console.log(`SNS Cancel: Found ${visibleReasonElements.length} elements for reason "${reasonText}"`);

      if (visibleReasonElements.length > 0) {
        // Handle radio buttons or clickable elements
        const clickableElement = visibleReasonElements.find(el =>
          el.tagName === 'INPUT' && el.type === 'radio' ||
          el.tagName === 'LABEL' ||
          el.onclick ||
          el.closest('[role="radio"]') ||
          el.closest('[role="option"]')
        );

        if (clickableElement) {
          clickableElement.click();
          reasonClicked = true;
          console.log(`SNS Cancel: Selected reason: "${reasonText}"`);
          break;
        }
      }
    }

    if (!reasonClicked) {
      console.log('SNS Cancel: Could not find reason selector, trying fallback...');
      reasonClicked = await clickByAnyText(reasonOptions, false, 5000);
    }

    if (reasonClicked) {
      console.log('SNS Cancel: Reason selected');
    } else {
      console.log('SNS Cancel: Could not select reason (may not be required)');
    }

    await sleep(1500);

    // 3) Confirm cancellation - look for the final confirmation button
    console.log('SNS Cancel: Looking for confirmation button...');
    await sleep(1000);

    const confirmOptions = [
      'Cancel my subscription',
      'Confirm cancellation',
      'Yes, cancel subscription',
      'Cancel subscription',
      'Confirm',
      'Yes, cancel',
      'Proceed',
      'Continue',
      'Yes',
      'OK',
      'Submit'
    ];

    let confirmClicked = false;

    // First try to find confirmation in modals or dialogs
    const modalSelectors = [
      '[role="dialog"]',
      '.modal',
      '.popup',
      '.overlay',
      '[class*="modal"]',
      '[class*="dialog"]',
      '[class*="popup"]'
    ];

    for (const selector of modalSelectors) {
      const modal = document.querySelector(selector);
      if (modal) {
        console.log('SNS Cancel: Found modal/dialog, searching within it');

        for (const confirmText of confirmOptions) {
          const elements = byText(modal, confirmText, ['button', 'a', 'input']);
          const visibleConfirmElements = elements.filter(el => visible(el));

          console.log(`SNS Cancel: Found ${visibleConfirmElements.length} elements for "${confirmText}" in modal`);

          if (visibleConfirmElements.length > 0) {
            const buttonElement = visibleConfirmElements.find(el =>
              el.tagName === 'BUTTON' ||
              (el.tagName === 'INPUT' && el.type === 'submit') ||
              el.classList.contains('btn') ||
              el.classList.contains('button')
            );

            if (buttonElement) {
              buttonElement.click();
              confirmClicked = true;
              console.log(`SNS Cancel: Clicked confirmation in modal: "${confirmText}"`);
              break;
            }
          }
        }
        if (confirmClicked) break;
      }
    }

    // If no modal confirmation found, look in the whole document
    if (!confirmClicked) {
      console.log('SNS Cancel: No modal confirmation found, searching whole document');
      for (const confirmText of confirmOptions) {
        const elements = byText(document, confirmText, ['button', 'a', 'input']);
        const visibleConfirmElements = elements.filter(el => visible(el));

        console.log(`SNS Cancel: Found ${visibleConfirmElements.length} elements for "${confirmText}"`);

        if (visibleConfirmElements.length > 0) {
          const buttonElement = visibleConfirmElements.find(el =>
            el.tagName === 'BUTTON' ||
            (el.tagName === 'INPUT' && el.type === 'submit') ||
            el.classList.contains('btn') ||
            el.classList.contains('button')
          );

          if (buttonElement) {
            buttonElement.click();
            confirmClicked = true;
            console.log(`SNS Cancel: Clicked confirmation: "${confirmText}"`);
            break;
          }
        }
      }
    }

    if (!confirmClicked) {
      console.log('SNS Cancel: Could not find confirmation button, trying fallback...');
      confirmClicked = await clickByAnyText(confirmOptions, false, 8000);
    }

    if (!confirmClicked) {
      console.log('SNS Cancel: Failed to find confirmation button');
      return;
    }

    console.log('SNS Cancel: Confirmation clicked');

    // Wait for redirect/confirmation and check for additional popups
    await sleep(3000);

    // Check for any additional confirmation dialogs or popups
    console.log('SNS Cancel: Checking for additional confirmation dialogs...');
    const additionalConfirmations = [
      'Yes, cancel',
      'Confirm',
      'OK',
      'Continue',
      'Proceed'
    ];

    for (const confirmText of additionalConfirmations) {
      const elements = byText(document, confirmText, ['button', 'a', 'input']);
      const visibleElements = elements.filter(el => visible(el));

      if (visibleElements.length > 0) {
        const buttonElement = visibleElements.find(el =>
          el.tagName === 'BUTTON' ||
          (el.tagName === 'INPUT' && el.type === 'submit')
        );

        if (buttonElement) {
          console.log(`SNS Cancel: Found additional confirmation: "${confirmText}", clicking...`);
          buttonElement.click();
          await sleep(1000);
          break;
        }
      }
    }

    // Check if we've been redirected to a confirmation page
    await sleep(2000);

    const currentIsConfirmationPage = /cancellation|confirmed|success|thank|complete/i.test(location.href) ||
                                    document.body.textContent.toLowerCase().includes('cancellation confirmed') ||
                                    document.body.textContent.toLowerCase().includes('successfully cancelled') ||
                                    document.body.textContent.toLowerCase().includes('has been cancelled') ||
                                    document.querySelector('[data-csa-c-content-id*="confirmation"]') ||
                                    document.querySelector('.a-alert-success');

    if (currentIsConfirmationPage) {
      console.log('SNS Cancel: Detected confirmation page after cancellation, advancing...');
      // Tell background to advance to next URL
      await chrome.runtime.sendMessage({ type: 'sns:advance' });
      console.log('SNS Cancel: Advanced to next item from confirmation page');
      return;
    }

    // Final wait before advancing
    await sleep(1500);

    // Tell background to advance to next URL
    await chrome.runtime.sendMessage({ type: 'sns:advance' });
    console.log('SNS Cancel: Process completed, advancing to next item');

  } catch (error) {
    console.error('SNS Cancel: Error during cancellation process:', error);
  }
}

run().catch(console.error);
