// Background script for Magic Fill Chrome Extension - MV3 Compatible

// Install/Update handler
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    // Set default settings on first install
    const defaultSettings = {
      isEnabled: true,
      clipboardAutoFill: true,
      instantFill: true,
      respectUserEdits: true,
      fillOptionalFields: false,
      smartOtpDetection: true,
      clipboardTimeLimit: 5
    };
    
    chrome.storage.sync.set({
      magicFillSettings: defaultSettings,
      magicFillProfiles: [],
      activeProfileId: null
    });
  }
});

// Handle action button click
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.tabs.sendMessage(tab.id, { action: 'triggerFill' });
  } catch (error) {
    // Tab might not have content script, inject it
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });
      // Try again after injection
      setTimeout(() => {
        chrome.tabs.sendMessage(tab.id, { action: 'triggerFill' });
      }, 100);
    } catch (e) {
      console.log('Cannot inject content script:', e);
    }
  }
});

// Handle keyboard shortcuts
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === 'trigger-fill') {
    try {
      await chrome.tabs.sendMessage(tab.id, { action: 'triggerFill' });
    } catch (error) {
      console.log('Error sending message:', error);
    }
  }
});

// Handle messages from content script and popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  const handleAsync = async () => {
    try {
      if (request.action === 'getSettings') {
        const result = await chrome.storage.sync.get(['magicFillSettings']);
        return result.magicFillSettings || {};
      }
      
      if (request.action === 'saveSettings') {
        await chrome.storage.sync.set({ magicFillSettings: request.settings });
        return { success: true };
      }
      
      if (request.action === 'getProfiles') {
        const result = await chrome.storage.sync.get(['magicFillProfiles', 'activeProfileId']);
        return {
          profiles: result.magicFillProfiles || [],
          activeProfileId: result.activeProfileId || null
        };
      }
      
      if (request.action === 'saveProfiles') {
        await chrome.storage.sync.set({ 
          magicFillProfiles: request.profiles,
          activeProfileId: request.activeProfileId 
        });
        return { success: true };
      }
      
      if (request.action === 'getClipboardHistory') {
        const result = await chrome.storage.local.get(['clipboardHistory']);
        return result.clipboardHistory || [];
      }
      
      if (request.action === 'saveClipboardHistory') {
        await chrome.storage.local.set({ clipboardHistory: request.history });
        return { success: true };
      }
      
      // Clipboard access handler for content script
      if (request.action === 'getClipboardText') {
        try {
          const text = await navigator.clipboard.readText();
          return { text: text };
        } catch (error) {
          return { error: 'Clipboard access denied' };
        }
      }
      
      return { success: false, error: 'Unknown action' };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  // Handle async response
  handleAsync().then(sendResponse);
  return true;
});

// Monitor tab updates to inject content script if needed
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {  
  if (changeInfo.status === 'complete' && tab.url && !tab.url.startsWith('chrome://')) {
    try {
      // Check if content script is already injected by sending a test message
      await chrome.tabs.sendMessage(tabId, { action: 'ping' });
    } catch (error) {
      // Content script not injected, inject it
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tabId },
          files: ['content.js']
        });
      } catch (e) {
        // Ignore injection errors (e.g., chrome:// pages)
      }
    }
  }
});