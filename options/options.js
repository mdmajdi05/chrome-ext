// Options page script for Magic Fill Chrome Extension - MV3 Compatible

let profiles = [];
let settings = {
  aiModeEnabled: false,
  aiConfig: {
    chatgptKeys: [],
    geminiKeys: [],
    claudeKeys: []
  }
};
let selectedProfile = null;
let clipboardHistory = [];
let isLoading = false;

document.addEventListener('DOMContentLoaded', async () => {
  try {
    await loadData();
    initializeUI();
    setupEventListeners();
    startClipboardMonitoring();
  } catch (error) {
    console.error('Error initializing options page:', error);
  }
});

async function loadData() {
  try {
    // Load settings
    const loadedSettings = await sendMessage({ action: 'getSettings' }) || {};
    settings = {
      isEnabled: loadedSettings.isEnabled ?? true,
      clipboardAutoFill: loadedSettings.clipboardAutoFill ?? true,
      instantFill: loadedSettings.instantFill ?? true,
      respectUserEdits: loadedSettings.respectUserEdits ?? true,
      fillOptionalFields: loadedSettings.fillOptionalFields ?? false,
      smartOtpDetection: loadedSettings.smartOtpDetection ?? true,
      clipboardTimeLimit: loadedSettings.clipboardTimeLimit ?? 5,
      aiModeEnabled: loadedSettings.aiModeEnabled ?? false,
      aiConfig: loadedSettings.aiConfig || { chatgptKeys: [], geminiKeys: [], claudeKeys: [] }
    };

    // Load profiles
    const profileData = await sendMessage({ action: 'getProfiles' }) || { profiles: [], activeProfileId: null };
    profiles = profileData.profiles || [];
    
    // Mark active profile
    profiles.forEach(profile => {
      profile.isActive = profile.id === profileData.activeProfileId;
    });
    
    // Load clipboard history
    clipboardHistory = await sendMessage({ action: 'getClipboardHistory' }) || [];
  } catch (error) {
    console.error('Error loading data:', error);
    // Set defaults
    settings = {
      isEnabled: true,
      clipboardAutoFill: true,
      instantFill: true,
      respectUserEdits: true,
      fillOptionalFields: false,
      smartOtpDetection: true,
      clipboardTimeLimit: 5
    };
    profiles = [];
    clipboardHistory = [];
  }
}

function initializeUI() {
  updateSettingsUI();
  updateProfilesList();
  updateActiveProfileBanner();
  updateClipboardMonitor();
  updateAISettingsUI();
}

function setupEventListeners() {
    // AI Mode toggle
    const aiToggle = document.getElementById('aiModeToggle');
    if (aiToggle) {
      aiToggle.addEventListener('click', async () => {
        settings.aiModeEnabled = !settings.aiModeEnabled;
        await saveSettings();
        updateAISettingsUI();
      });
    }

    // AI Key inputs
    ['chatgpt', 'gemini', 'claude'].forEach(model => {
      const keyInput = document.getElementById(`${model}KeysInput`);
      if (keyInput) {
        keyInput.value = (settings.aiConfig?.[`${model}Keys`] || []).join('\n');
        keyInput.addEventListener('change', async (e) => {
          settings.aiConfig[`${model}Keys`] = e.target.value.split(/\n|,/).map(k => k.trim()).filter(Boolean);
          await saveSettings();
        });
      }
    });
  // Main toggle
  document.getElementById('mainToggle').addEventListener('click', async () => {
    if (isLoading) return;
    
    settings.isEnabled = !settings.isEnabled;
    await saveSettings();
    updateSettingsUI();
  });

  // Settings toggles
  const settingToggles = [
    'clipboardAutoFillToggle',
    'instantFillToggle', 
    'respectUserEditsToggle',
    'fillOptionalFieldsToggle',
    'smartOtpDetectionToggle'
  ];

  settingToggles.forEach(toggleId => {
    document.getElementById(toggleId).addEventListener('click', async () => {
      if (isLoading) return;
      
      const settingKey = toggleId.replace('Toggle', '');
      settings[settingKey] = !settings[settingKey];
      await saveSettings();
      updateSettingsUI();
    });
  });

  // Clipboard time limit slider
  const slider = document.getElementById('clipboardTimeLimitSlider');
  slider.addEventListener('input', async (e) => {
    settings.clipboardTimeLimit = parseInt(e.target.value);
    await saveSettings();
    updateSettingsUI();
  });

  // Create profile buttons
  document.getElementById('createProfileBtn').addEventListener('click', showCreateModal);
  document.getElementById('createFirstProfileBtn').addEventListener('click', showCreateModal);
  
  // Modal events
  document.getElementById('closeCreateModalBtn').addEventListener('click', hideCreateModal);
  document.getElementById('cancelCreateBtn').addEventListener('click', hideCreateModal);
  document.getElementById('confirmCreateBtn').addEventListener('click', createProfile);

  // Profile editor events
  document.getElementById('cancelEditBtn').addEventListener('click', cancelEdit);
  document.getElementById('saveProfileBtn').addEventListener('click', saveProfile);
  document.getElementById('deleteProfileBtn').addEventListener('click', deleteProfile);
  document.getElementById('addFieldBtn').addEventListener('click', addField);

  // Demo form events
  document.getElementById('clearDemoBtn').addEventListener('click', clearDemoForm);
  
  // Clipboard refresh
  document.getElementById('refreshClipboardBtn').addEventListener('click', refreshClipboard);

  // Close modal on outside click
  document.getElementById('createProfileModal').addEventListener('click', (e) => {
    if (e.target.id === 'createProfileModal') {
      hideCreateModal();
    }
  });

  // Enter key for modal input
  document.getElementById('newProfileName').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      createProfile();
    }
  });
}

function updateSettingsUI() {
    updateAISettingsUI();

  }

  function updateAISettingsUI() {
    const aiToggle = document.getElementById('aiModeToggle');
    if (aiToggle) {
      aiToggle.classList.toggle('active', settings.aiModeEnabled);
      aiToggle.textContent = settings.aiModeEnabled ? 'AI Mode: ON' : 'AI Mode: OFF';
    }
    ['chatgpt', 'gemini', 'claude'].forEach(model => {
      const keyInput = document.getElementById(`${model}KeysInput`);
      if (keyInput) {
        keyInput.value = (settings.aiConfig?.[`${model}Keys`] || []).join('\n');
        keyInput.disabled = !settings.aiModeEnabled;
      }
    });
  // Main toggle
  document.getElementById('mainToggle').classList.toggle('active', settings.isEnabled);

  // Setting toggles
  const settingMapping = {
    'clipboardAutoFillToggle': 'clipboardAutoFill',
    'instantFillToggle': 'instantFill',
    'respectUserEditsToggle': 'respectUserEdits',
    'fillOptionalFieldsToggle': 'fillOptionalFields',
    'smartOtpDetectionToggle': 'smartOtpDetection'
  };

  Object.entries(settingMapping).forEach(([toggleId, settingKey]) => {
    document.getElementById(toggleId).classList.toggle('active', settings[settingKey]);
  });

  // Slider
  document.getElementById('clipboardTimeLimitSlider').value = settings.clipboardTimeLimit;
  document.getElementById('clipboardTimeLimitValue').textContent = `${settings.clipboardTimeLimit} minutes`;
}

function updateProfilesList() {
  const profileList = document.getElementById('profileList');
  const emptyState = document.getElementById('emptyState');

  if (profiles.length === 0) {
    profileList.style.display = 'none';
    emptyState.style.display = 'block';
    return;
  }

  profileList.style.display = 'block';
  emptyState.style.display = 'none';

  profileList.innerHTML = profiles.map(profile => `
    <div class="profile-item ${profile.isActive ? 'active' : ''}" data-profile-id="${profile.id}">
      <div class="profile-info">
        <div class="profile-name">${escapeHtml(profile.name)}</div>
        <div class="profile-fields">${profile.fields?.length || 0} fields configured</div>
      </div>
      <div class="profile-actions">
        <button class="btn btn-outline action-btn" data-action="activate" data-profile-id="${profile.id}">
          ${profile.isActive ? 'Active' : 'Activate'}
        </button>
        <button class="btn btn-secondary action-btn" data-action="edit" data-profile-id="${profile.id}">Edit</button>
        <button class="btn btn-outline action-btn" data-action="duplicate" data-profile-id="${profile.id}">Copy</button>
      </div>
    </div>
  `).join('');

  // Add event listeners to profile action buttons
  profileList.addEventListener('click', handleProfileAction);
}

function handleProfileAction(e) {
  const button = e.target.closest('[data-action]');
  if (!button) return;

  const action = button.dataset.action;
  const profileId = button.dataset.profileId;

  switch (action) {
    case 'activate':
      activateProfile(profileId);
      break;
    case 'edit':
      editProfile(profileId);
      break;
    case 'duplicate':
      duplicateProfile(profileId);
      break;
  }
}

function updateActiveProfileBanner() {
  const activeProfile = profiles.find(p => p.isActive);
  const banner = document.getElementById('activeProfileBanner');
  const text = document.getElementById('activeProfileText');

  if (activeProfile) {
    banner.style.display = 'block';
    text.textContent = `${activeProfile.name} - ${activeProfile.fields?.length || 0} fields configured`;
  } else {
    banner.style.display = 'none';
  }
}

function showCreateModal() {
  document.getElementById('createProfileModal').style.display = 'flex';
  document.getElementById('newProfileName').focus();
}

function hideCreateModal() {
  document.getElementById('createProfileModal').style.display = 'none';
  document.getElementById('newProfileName').value = '';
}

async function createProfile() {
  if (isLoading) return;

  const name = document.getElementById('newProfileName').value.trim();
  if (!name) {
    alert('Please enter a profile name');
    return;
  }

  isLoading = true;
  try {
    const newProfile = {
      id: Date.now().toString(),
      name,
      isActive: profiles.length === 0, // First profile is active by default
      fields: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    profiles.push(newProfile);
    await saveProfiles();
    
    hideCreateModal();
    updateProfilesList();
    updateActiveProfileBanner();
    
    if (newProfile.isActive) {
      editProfile(newProfile.id);
    }
  } catch (error) {
    console.error('Error creating profile:', error);
    alert('Error creating profile. Please try again.');
  } finally {
    isLoading = false;
  }
}

function editProfile(profileId) {
  selectedProfile = profiles.find(p => p.id === profileId);
  if (!selectedProfile) return;

  document.getElementById('profileEditorSection').style.display = 'block';
  document.getElementById('profileName').value = selectedProfile.name;
  document.getElementById('deleteProfileBtn').style.display = 'block';
  
  // Ensure fields array exists
  if (!selectedProfile.fields) {
    selectedProfile.fields = [];
  }
  
  updateFieldsUI();
  
  // Scroll to editor
  document.getElementById('profileEditorSection').scrollIntoView({ behavior: 'smooth' });
}

function cancelEdit() {
  selectedProfile = null;
  document.getElementById('profileEditorSection').style.display = 'none';
}

async function saveProfile() {
  if (!selectedProfile || isLoading) return;

  const name = document.getElementById('profileName').value.trim();
  if (!name) {
    alert('Please enter a profile name');
    return;
  }

  isLoading = true;
  try {
    selectedProfile.name = name;
    selectedProfile.updatedAt = new Date().toISOString();

    // Update fields from UI
    const fieldElements = document.querySelectorAll('.field-item');
    selectedProfile.fields = Array.from(fieldElements).map(element => {
      const id = element.dataset.fieldId;
      const label = element.querySelector('[data-field="label"]')?.value || '';
      const value = element.querySelector('[data-field="value"]')?.value || '';
      const type = element.querySelector('[data-field="type"]')?.value || 'text';
      const isOptional = element.querySelector('[data-field="isOptional"]')?.checked || false;
      const otpLengthElement = element.querySelector('[data-field="otpLength"]');
      const otpLength = otpLengthElement?.value;

      const field = {
        id,
        label,
        value,
        type,
        isOptional
      };

      if (type === 'otp' && otpLength && otpLength !== 'any') {
        field.otpLength = parseInt(otpLength);
      }

      return field;
    });

    await saveProfiles();
    updateProfilesList();
    updateActiveProfileBanner();
    
    // Show success feedback
    const saveBtn = document.getElementById('saveProfileBtn');
    const originalText = saveBtn.textContent;
    saveBtn.textContent = 'Saved!';
    setTimeout(() => {
      saveBtn.textContent = originalText;
    }, 1500);
  } catch (error) {
    console.error('Error saving profile:', error);
    alert('Error saving profile. Please try again.');
  } finally {
    isLoading = false;
  }
}

async function deleteProfile() {
  if (!selectedProfile || isLoading) return;
  
  if (!confirm(`Are you sure you want to delete "${selectedProfile.name}"?`)) return;

  isLoading = true;
  try {
    profiles = profiles.filter(p => p.id !== selectedProfile.id);
    
    // If deleted profile was active, make first profile active
    if (selectedProfile.isActive && profiles.length > 0) {
      profiles[0].isActive = true;
    }

    await saveProfiles();
    cancelEdit();
    updateProfilesList();
    updateActiveProfileBanner();
  } catch (error) {
    console.error('Error deleting profile:', error);
    alert('Error deleting profile. Please try again.');
  } finally {
    isLoading = false;
  }
}

async function activateProfile(profileId) {
  if (isLoading) return;

  isLoading = true;
  try {
    profiles.forEach(p => p.isActive = p.id === profileId);
    await saveProfiles();
    updateProfilesList();
    updateActiveProfileBanner();
  } catch (error) {
    console.error('Error activating profile:', error);
    alert('Error activating profile. Please try again.');
  } finally {
    isLoading = false;
  }
}

async function duplicateProfile(profileId) {
  if (isLoading) return;

  const profile = profiles.find(p => p.id === profileId);
  if (!profile) return;

  isLoading = true;
  try {
    const newProfile = {
      ...profile,
      id: Date.now().toString(),
      name: `${profile.name} (Copy)`,
      isActive: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      fields: profile.fields ? [...profile.fields] : []
    };

    profiles.push(newProfile);
    await saveProfiles();
    updateProfilesList();
  } catch (error) {
    console.error('Error duplicating profile:', error);
    alert('Error duplicating profile. Please try again.');
  } finally {
    isLoading = false;
  }
}

function addField() {
  if (!selectedProfile) return;

  const newField = {
    id: Date.now().toString(),
    label: '',
    value: '',
    type: 'text',
    isOptional: false
  };

  if (!selectedProfile.fields) {
    selectedProfile.fields = [];
  }

  selectedProfile.fields.push(newField);
  updateFieldsUI();
}

function updateFieldsUI() {
  const container = document.getElementById('fieldsContainer');
  if (!selectedProfile || !selectedProfile.fields) {
    container.innerHTML = '';
    return;
  }

  container.innerHTML = selectedProfile.fields.map((field, index) => `
    <div class="field-item" data-field-id="${field.id}">
      <div class="field-summary" onclick="toggleFieldCompression(this)">
        <div>
          <strong>${escapeHtml(field.label || 'New Field')}</strong>
          <span class="field-type-badge">${field.type}</span>
        </div>
        <div>
          ${field.isOptional ? '<span style="color: #6b7280;">Optional</span>' : ''}
          <button type="button" onclick="removeField('${field.id}')" class="btn btn-outline action-btn">Remove</button>
        </div>
      </div>
      <div class="field-details">
        <div class="form-group">
          <label>Label</label>
          <input type="text" data-field="label" value="${escapeHtml(field.label)}" placeholder="Field label">
        </div>
        <div class="form-group">
          <label>Value</label>
          <input type="text" data-field="value" value="${escapeHtml(field.value)}" placeholder="Field value">
        </div>
        <div class="form-group">
          <label>Type</label>
          <select data-field="type" onchange="handleFieldTypeChange(this)">
            <option value="text" ${field.type === 'text' ? 'selected' : ''}>Text</option>
            <option value="email" ${field.type === 'email' ? 'selected' : ''}>Email</option>
            <option value="number" ${field.type === 'number' ? 'selected' : ''}>Number</option>
            <option value="tel" ${field.type === 'tel' ? 'selected' : ''}>Phone</option>
            <option value="password" ${field.type === 'password' ? 'selected' : ''}>Password</option>
            <option value="url" ${field.type === 'url' ? 'selected' : ''}>URL</option>
            <option value="otp" ${field.type === 'otp' ? 'selected' : ''}>OTP</option>
          </select>
        </div>
        <div class="form-group">
          <label>
            <input type="checkbox" data-field="isOptional" ${field.isOptional ? 'checked' : ''}>
            Optional Field
          </label>
        </div>
        ${field.type === 'otp' ? `
          <div class="form-group">
            <label>OTP Length</label>
            <select data-field="otpLength">
              <option value="any" ${!field.otpLength ? 'selected' : ''}>Any Length</option>
              <option value="4" ${field.otpLength === 4 ? 'selected' : ''}>4 digits</option>
              <option value="5" ${field.otpLength === 5 ? 'selected' : ''}>5 digits</option>
              <option value="6" ${field.otpLength === 6 ? 'selected' : ''}>6 digits</option>
              <option value="8" ${field.otpLength === 8 ? 'selected' : ''}>8 digits</option>
            </select>
          </div>
        ` : ''}
      </div>
    </div>
  `).join('');
}

function toggleFieldCompression(element) {
  const fieldItem = element.closest('.field-item');
  fieldItem.classList.toggle('compressed');
  element.classList.toggle('compressed-only');
}

function handleFieldTypeChange(select) {
  const fieldItem = select.closest('.field-item');
  const fieldId = fieldItem.dataset.fieldId;
  const field = selectedProfile.fields.find(f => f.id === fieldId);
  if (field) {
    field.type = select.value;
    updateFieldsUI();
  }
}

function removeField(fieldId) {
  if (selectedProfile && selectedProfile.fields) {
    selectedProfile.fields = selectedProfile.fields.filter(f => f.id !== fieldId);
    updateFieldsUI();
  }
}

function clearDemoForm() {
  const demoInputs = document.querySelectorAll('.demo-form input');
  demoInputs.forEach(input => {
    input.value = '';
    input.removeAttribute('data-magic-fill');
    input.classList.remove('magic-fill-highlight');
  });
}

async function saveSettings() {
  try {
    await sendMessage({ 
      action: 'saveSettings', 
      settings 
    });
  } catch (error) {
    console.error('Error saving settings:', error);
  }
}

async function saveProfiles() {
  try {
    const activeProfileId = profiles.find(p => p.isActive)?.id || null;
    await sendMessage({ 
      action: 'saveProfiles', 
      profiles,
      activeProfileId
    });
  } catch (error) {
    console.error('Error saving profiles:', error);
    throw error;
  }
}

// Clipboard monitoring
function startClipboardMonitoring() {
  updateClipboardMonitor();
  setInterval(updateClipboardMonitor, 5000); // Check every 5 seconds
}

async function updateClipboardMonitor() {
  try {
    // Reload clipboard history
    clipboardHistory = await sendMessage({ action: 'getClipboardHistory' }) || [];

    const container = document.getElementById('clipboardContent');
    
    if (clipboardHistory.length === 0) {
      container.innerHTML = '<p>No clipboard data detected</p>';
      return;
    }

    container.innerHTML = clipboardHistory.slice(0, 5).map(item => `
      <div class="clipboard-item">
        <div>
          <div class="clipboard-value" title="${escapeHtml(item.value)}">${escapeHtml(item.value.substring(0, 30))}${item.value.length > 30 ? '...' : ''}</div>
          <div class="clipboard-meta">Type: ${item.type} | Length: ${item.length} | ${formatTimeAgo(new Date(item.timestamp))}</div>
        </div>
        <div class="clipboard-meta">Confidence: ${Math.round(item.confidence * 100)}%</div>
      </div>
    `).join('');
  } catch (error) {
    console.error('Error updating clipboard monitor:', error);
  }
}

function refreshClipboard() {
  updateClipboardMonitor();
  
  // Show feedback
  const btn = document.getElementById('refreshClipboardBtn');
  const originalText = btn.textContent;
  btn.textContent = 'Refreshed!';
  setTimeout(() => {
    btn.textContent = originalText;
  }, 1500);
}

function formatTimeAgo(date) {
  const now = new Date();
  const diff = now - date;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  return date.toLocaleDateString();
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

async function sendMessage(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        console.error('Runtime error:', chrome.runtime.lastError);
        resolve(null);
      } else {
        resolve(response);
      }
    });
  });
}

// Global functions for inline event handlers
window.toggleFieldCompression = toggleFieldCompression;
window.handleFieldTypeChange = handleFieldTypeChange;
window.removeField = removeField;