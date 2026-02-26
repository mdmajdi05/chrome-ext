// Content script for Magic Fill Chrome Extension - MV3 Compatible

class MagicFillExtension {
    constructor() {
        this.settings = {};
        this.profiles = [];
        this.activeProfile = null;
        this.clipboardHistory = [];
        this.currentClipboardData = null;
        this.isEnabled = false;
        this.monitoringClipboard = false;
        this.lastUrl = window.location.href;
        this.pageObserver = null;
        this.clipboardInterval = null;
        this.initialized = false;
        
        this.init();
    }
        // AI utility: handles multiple models and key rotation
        async getAICompletion(prompt, context = {}) {
            if (!this.settings || !this.settings.aiModeEnabled) return null;
            const aiConfig = this.settings.aiConfig || {};
            const models = [
                { name: 'chatgpt', keys: aiConfig.chatgptKeys || [] },
                { name: 'gemini', keys: aiConfig.geminiKeys || [] },
                { name: 'claude', keys: aiConfig.claudeKeys || [] }
            ];
            for (const model of models) {
                for (const key of model.keys) {
                    try {
                        // Example: OpenAI API call (expand for other models)
                        if (model.name === 'chatgpt') {
                            const res = await fetch('https://api.openai.com/v1/chat/completions', {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json',
                                    'Authorization': `Bearer ${key}`
                                },
                                body: JSON.stringify({
                                    model: 'gpt-3.5-turbo',
                                    messages: [
                                        { role: 'system', content: 'You are a helpful assistant for form autofill.' },
                                        { role: 'user', content: prompt }
                                    ],
                                    max_tokens: 30
                                })
                            });
                            if (res.ok) {
                                const data = await res.json();
                                const text = data.choices?.[0]?.message?.content?.trim();
                                if (text) return text;
                            } else if (res.status === 401 || res.status === 429) {
                                continue; // Key expired or rate limited, try next
                            }
                        }
                        // TODO: Add Gemini, Claude, etc. API logic here
                    } catch (e) {
                        continue;
                    }
                }
            }
            return null;
        }

    async init() {
        if (this.initialized) return;
        
        try {
            await this.loadSettings();
            await this.loadProfiles();
            await this.loadClipboardHistory();
            
            if (this.settings.isEnabled) {
                this.startClipboardMonitoring();
                this.setupPageMonitoring();
                setTimeout(() => this.autoDetectAndFill(), 1000);
            }
            
            this.addVisualFeedback();
            this.initialized = true;
        } catch (error) {
            console.log('Magic Fill initialization error:', error);
        }
    }

    async loadSettings() {
        try {
            const response = await chrome.runtime.sendMessage({ action: 'getSettings' });
            this.settings = response || {
                isEnabled: true,
                clipboardAutoFill: true,
                instantFill: true,
                respectUserEdits: true,
                fillOptionalFields: false,
                smartOtpDetection: true,
                clipboardTimeLimit: 5
            };
            this.isEnabled = this.settings.isEnabled;
        } catch (error) {
            console.log('Error loading settings:', error);
            this.settings = {
                isEnabled: true,
                clipboardAutoFill: true,
                instantFill: true,
                respectUserEdits: true,
                fillOptionalFields: false,
                smartOtpDetection: true,
                clipboardTimeLimit: 5
            };
        }
    }

    async loadProfiles() {
        try {
            const response = await chrome.runtime.sendMessage({ action: 'getProfiles' });
            this.profiles = response?.profiles || [];
            this.activeProfile = this.profiles.find(p => p.id === response?.activeProfileId);
            
            // Create default profile if none exists
            if (this.profiles.length === 0) {
                this.createDefaultProfile();
            }
        } catch (error) {
            console.log('Error loading profiles:', error);
            this.profiles = [];
            this.activeProfile = null;
            this.createDefaultProfile();
        }
    }

    createDefaultProfile() {
        const defaultProfile = {
            id: 'default-profile',
            name: 'Default Profile',
            fields: [
                { type: 'email', value: 'user@example.com', label: 'Email' },
                { type: 'text', value: 'John Doe', label: 'Full Name' },
                { type: 'fullname', value: 'Md Khaleeque Akhtar', label: 'Full Name' },
                { type: 'firstname', value: 'Md Khaleeque', label: 'First Name' },
                { type: 'lastname', value: 'Akhtar', label: 'Last Name' },
                { type: 'tel', value: '+1234567890', label: 'Phone' }
            ]
        };

        this.profiles = [defaultProfile];
        this.activeProfile = defaultProfile;

        // Save to storage
        chrome.runtime.sendMessage({
            action: 'saveProfiles',
            profiles: this.profiles,
            activeProfileId: defaultProfile.id
        }).catch(() => {
            console.log('Failed to save default profile');
        });
    }

    async loadClipboardHistory() {
        try {
            const response = await chrome.runtime.sendMessage({ action: 'getClipboardHistory' });
            this.clipboardHistory = response || [];
        } catch (error) {
            console.log('Error loading clipboard history:', error);
            this.clipboardHistory = [];
        }
    }

    startClipboardMonitoring() {
        if (this.monitoringClipboard) return;
        
        this.monitoringClipboard = true;
        this.checkClipboardViaBackground();
        
        // Check clipboard every 3 seconds
        this.clipboardInterval = setInterval(() => {
            this.checkClipboardViaBackground();
        }, 3000);
        
        // Also check on window focus
        window.addEventListener('focus', () => {
            setTimeout(() => this.checkClipboardViaBackground(), 100);
        });
    }

    async checkClipboardViaBackground() {
        try {
            if (!document.hasFocus()) return;
            
            const response = await chrome.runtime.sendMessage({ action: 'getClipboardText' });
            if (!response || !response.text || response.text === this.currentClipboardData?.value) return;
            
            const clipboardData = this.analyzeClipboardContent(response.text);
            this.currentClipboardData = clipboardData;
            
            // Add to history
            this.clipboardHistory.unshift(clipboardData);
            this.clipboardHistory = this.clipboardHistory.slice(0, 10);
            
            // Save to storage
            try {
                await chrome.runtime.sendMessage({
                    action: 'saveClipboardHistory',
                    history: this.clipboardHistory
                });
            } catch (error) {
                console.log('Error saving clipboard history:', error);
            }
            
            // Trigger auto-fill if enabled
            if (this.settings.clipboardAutoFill && this.settings.instantFill) {
                setTimeout(() => this.autoDetectAndFill(), 200);
            }
        } catch (error) {
            // Clipboard access not available
        }
    }

    analyzeClipboardContent(text) {
        const trimmed = text.trim();
        const isNumeric = /^\d+$/.test(trimmed);
        const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
        
        // OTP detection
        const otpResult = this.detectOtpPattern(trimmed);
        
        let type = 'text';
        let confidence = 0.5;
        
        if (otpResult.isOtp) {
            type = 'otp';
            confidence = otpResult.confidence;
        } else if (isEmail) {
            type = 'email';
            confidence = 0.9;
        } else if (isNumeric) {
            type = 'number';
            confidence = 0.7;
        }
        
        return {
            value: trimmed,
            type,
            timestamp: new Date(),
            length: trimmed.length,
            isNumeric,
            confidence
        };
    }

    detectOtpPattern(text) {
        const numbers = text.match(/\d+/g) || [];
        const allNumbers = numbers.join('');
        
        // Common OTP patterns
        const otpKeywords = ['otp', 'code', 'verify', 'verification', 'pin', 'token'];
        const hasKeywords = otpKeywords.some(keyword => 
            text.toLowerCase().includes(keyword)
        );
        
        // Check for common OTP lengths
        const commonLengths = [4, 5, 6, 8];
        const isCommonLength = commonLengths.includes(allNumbers.length);
        
        let confidence = 0;
        if (hasKeywords) confidence += 0.4;
        if (isCommonLength) confidence += 0.3;
        if (/^\d+$/.test(text.trim())) confidence += 0.3;
        
        return {
            isOtp: confidence >= 0.5,
            length: allNumbers.length,
            confidence,
            extractedNumbers: numbers,
            hasMultipleNumbers: numbers.length > 1
        };
    }

    async getSmartFillValue(fieldType, expectedLength, fieldLabel, inputElement) {
        console.log('Magic Fill: Looking for', fieldType, 'field with label:', fieldLabel);
        
        // First check active profile with improved matching
        if (this.activeProfile && this.activeProfile.fields) {
            console.log('Magic Fill: Active profile fields:', this.activeProfile.fields);
            
            // Try multiple matching strategies
            const matchingField = this.findBestMatchingField(fieldType, fieldLabel, inputElement);
            
            if (matchingField && matchingField.value) {
                console.log('Magic Fill: Found matching profile field:', matchingField);
                return matchingField.value;
            }
        }
        
        // Then check clipboard history (within time limit)
        const timeLimit = this.settings.clipboardTimeLimit * 60 * 1000;
        const now = new Date().getTime();
        
        const recentClipboard = this.clipboardHistory.filter(item => 
            now - new Date(item.timestamp).getTime() <= timeLimit
        );
        
        for (const item of recentClipboard) {
            if (fieldType === 'email' && item.type === 'email') {
                return item.value;
            }
            
            if (fieldType === 'otp' || fieldType === 'number') {
                if (item.type === 'otp' || item.type === 'number') {
                    // For OTP fields, try to match length
                    if (expectedLength) {
                        const numbers = item.value.match(/\d+/g) || [];
                        const matchingNumber = numbers.find(num => num.length === expectedLength);
                        if (matchingNumber) return matchingNumber;
                    }
                    
                    // For general number fields or if no specific length
                    const allNumbers = (item.value.match(/\d+/g) || []).join('');
                    if (allNumbers) return allNumbers;
                }
            }
            
            if (fieldType === 'tel' && (item.type === 'number' || /^\+?\d+/.test(item.value))) {
                return item.value;
            }
            
            if (fieldType === 'text' && item.type === 'text') {
                return item.value;
            }
        }
        
        // 3. AI fallback
        if (this.settings && this.settings.aiModeEnabled) {
            const prompt = `Suggest a value for the form field: ${fieldLabel || fieldType}. Context: ${inputElement?.outerHTML?.slice(0, 200)}`;
            return await this.getAICompletion(prompt);
        }
        
        console.log('Magic Filler Majdi: No matching value found');
        return null;
          }

    // NEW: Improved field matching logic
    findBestMatchingField(fieldType, fieldLabel, inputElement) {
        if (!this.activeProfile.fields) return null;

        const fields = this.activeProfile.fields;
        let bestMatch = null;
        let highestScore = 0;

        for (const field of fields) {
            let score = 0;

            // 1. Type matching (most important)
            if (field.type === fieldType) {
                score += 30;
            } else if (this.areTypesCompatible(field.type, fieldType)) {
                score += 15;
            }

            // 2. Label matching using multiple strategies
            if (field.label && fieldLabel) {
                const fieldLabelLower = field.label.toLowerCase();
                const inputLabelLower = fieldLabel.toLowerCase();

                // Exact match
                if (fieldLabelLower === inputLabelLower) {
                    score += 40;
                }
                // Contains match
                else if (fieldLabelLower.includes(inputLabelLower) || inputLabelLower.includes(fieldLabelLower)) {
                    score += 25;
                }
                // Similar words match
                else if (this.haveCommonWords(fieldLabelLower, inputLabelLower)) {
                    score += 20;
                }
                // Fuzzy match
                else {
                    const similarity = this.calculateSimilarity(fieldLabelLower, inputLabelLower);
                    score += similarity * 15;
                }
            }

            // 3. Input attributes matching
            if (inputElement) {
                const placeholder = (inputElement.placeholder || '').toLowerCase();
                const name = (inputElement.name || '').toLowerCase();
                const id = (inputElement.id || '').toLowerCase();

                if (field.label && (
                    placeholder.includes(field.label.toLowerCase()) ||
                    name.includes(field.label.toLowerCase()) ||
                    id.includes(field.label.toLowerCase())
                )) {
                    score += 10;
                }
            }

            // Update best match if this field has higher score
            if (score > highestScore) {
                highestScore = score;
                bestMatch = field;
            }
        }

        // Only return if we have a reasonably good match
        return highestScore >= 30 ? bestMatch : null;
    }

    // NEW: Check if field types are compatible
    areTypesCompatible(profileType, detectedType) {
        const compatibleTypes = {
            'text': ['email', 'tel', 'url', 'password'],
            'email': ['text'],
            'tel': ['text', 'number'],
            'number': ['tel'],
            'otp': ['number']
        };

        return compatibleTypes[profileType]?.includes(detectedType) || 
               compatibleTypes[detectedType]?.includes(profileType);
    }

    // NEW: Check if labels have common words
    haveCommonWords(text1, text2) {
        const commonFieldWords = [
            'name', 'email', 'mail', 'phone', 'mobile', 'tel', 'number',
            'address', 'city', 'state', 'zip', 'country', 'code', 'otp',
            'password', 'pass', 'username', 'user', 'login', 'id'
        ];

        const words1 = text1.split(/\W+/);
        const words2 = text2.split(/\W+/);

        return words1.some(word => 
            words2.includes(word) && commonFieldWords.includes(word)
        );
    }

    // NEW: Calculate string similarity
    calculateSimilarity(str1, str2) {
        // Remove common words that don't help with matching
        const commonWords = ['the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by'];
        const cleanStr1 = str1.split(/\W+/).filter(word => !commonWords.includes(word)).join(' ');
        const cleanStr2 = str2.split(/\W+/).filter(word => !commonWords.includes(word)).join(' ');

        // Simple similarity calculation
        const longer = cleanStr1.length > cleanStr2.length ? cleanStr1 : cleanStr2;
        const shorter = cleanStr1.length > cleanStr2.length ? cleanStr2 : cleanStr1;

        if (longer.length === 0) return 1.0;

        return (longer.length - this.editDistance(longer, shorter)) / parseFloat(longer.length);
    }

    // NEW: Edit distance calculation for similarity
    editDistance(s1, s2) {
        s1 = s1.toLowerCase();
        s2 = s2.toLowerCase();

        const costs = [];
        for (let i = 0; i <= s1.length; i++) {
            let lastValue = i;
            for (let j = 0; j <= s2.length; j++) {
                if (i === 0) {
                    costs[j] = j;
                } else {
                    if (j > 0) {
                        let newValue = costs[j - 1];
                        if (s1.charAt(i - 1) !== s2.charAt(j - 1)) {
                            newValue = Math.min(Math.min(newValue, lastValue), costs[j]) + 1;
                        }
                        costs[j - 1] = lastValue;
                        lastValue = newValue;
                    }
                }
            }
            if (i > 0) costs[s2.length] = lastValue;
        }
        return costs[s2.length];
    }

    // UPDATED: Improved field detection
    detectFieldFromInput(input) {
        const type = input.type || 'text';
        const name = (input.name || '').toLowerCase();
        const id = (input.id || '').toLowerCase();
        const placeholder = (input.placeholder || '').toLowerCase();
        const label = this.getFieldLabel(input).toLowerCase();
        const className = (input.className || '').toLowerCase();
        const ariaLabel = (input.getAttribute('aria-label') || '').toLowerCase();

        const allText = `${name} ${id} ${placeholder} ${label} ${className} ${ariaLabel}`.toLowerCase();

        // Smart detection for name fields
        if (/(first.?name|fname|given.?name)/.test(allText)) {
            return { type: 'firstname', label: this.cleanLabel(label || placeholder || name || id), isOptional: this.isOptionalField(input) };
        }
        if (/(last.?name|lname|surname|family.?name)/.test(allText)) {
            return { type: 'lastname', label: this.cleanLabel(label || placeholder || name || id), isOptional: this.isOptionalField(input) };
        }
        if (/(full.?name|name)/.test(allText)) {
            return { type: 'fullname', label: this.cleanLabel(label || placeholder || name || id), isOptional: this.isOptionalField(input) };
        }

        // Enhanced detection patterns with fuzzy matching
        const detectionPatterns = {
            'email': {
                patterns: ['email', 'e-mail', 'mail', 'username', 'userid', 'login', 'electronic mail'],
                type: 'email'
            },
            'phone': {
                patterns: ['phone', 'mobile', 'tel', 'telephone', 'contact', 'number', 'cell', 'whatsapp'],
                type: 'tel'
            },
            'otp': {
                patterns: ['otp', 'code', 'verify', 'verification', 'pin', 'token', 'security', '2fa', 'mfa', 'authenticator'],
                type: 'otp'
            },
            'address': {
                patterns: ['address', 'street', 'location', 'residence', 'home', 'house', 'building'],
                type: 'text'
            },
            'city': {
                patterns: ['city', 'town', 'village', 'municipality'],
                type: 'text'
            },
            'state': {
                patterns: ['state', 'province', 'region', 'county'],
                type: 'text'
            },
            'zip': {
                patterns: ['zip', 'postal', 'pincode', 'postcode'],
                type: 'text'
            },
            'country': {
                patterns: ['country', 'nation'],
                type: 'text'
            }
        };

        // Check each pattern category
        for (const [fieldType, patternData] of Object.entries(detectionPatterns)) {
            for (const pattern of patternData.patterns) {
                if (this.isPatternMatch(allText, pattern)) {
                    const maxLength = parseInt(input.maxLength) || undefined;
                    return { 
                        type: patternData.type, 
                        label: this.cleanLabel(label || placeholder || name || id),
                        isOptional: this.isOptionalField(input),
                        otpLength: (patternData.type === 'otp' && maxLength && maxLength <= 8) ? maxLength : undefined
                    };
                }
            }
        }

        // Fallback to type-based detection
        if (type === 'email') return { type: 'email', label: this.cleanLabel(label), isOptional: this.isOptionalField(input) };
        if (type === 'tel') return { type: 'tel', label: this.cleanLabel(label), isOptional: this.isOptionalField(input) };

        // Default to text
        return { type: 'text', label: this.cleanLabel(label), isOptional: this.isOptionalField(input) };
    }

    // NEW: Improved pattern matching with fuzzy logic
    isPatternMatch(text, pattern) {
        const patternWords = pattern.toLowerCase().split(/\W+/);
        const textWords = text.toLowerCase().split(/\W+/);
        
        // Check for exact word matches first
        for (const patternWord of patternWords) {
            if (patternWord.length < 3) continue; // Skip short words
            
            for (const textWord of textWords) {
                if (textWord.includes(patternWord) || patternWord.includes(textWord)) {
                    return true;
                }
                
                // Fuzzy match for common misspellings
                if (this.areWordsSimilar(patternWord, textWord)) {
                    return true;
                }
            }
        }
        
        return false;
    }

    // NEW: Check if words are similar (for misspellings)
    areWordsSimilar(word1, word2) {
        if (Math.abs(word1.length - word2.length) > 2) return false;
        
        const commonMisspellings = {
            'email': ['mail', 'emai', 'eail'],
            'phone': ['fone', 'phne', 'telephone'],
            'number': ['numbr', 'numbar', 'nmber'],
            'address': ['adress', 'addres', 'adres'],
            'verification': ['verify', 'verif', 'verfication']
        };

        // Check if words are known misspellings of each other
        if (commonMisspellings[word1]?.includes(word2) || commonMisspellings[word2]?.includes(word1)) {
            return true;
        }

        // Calculate similarity
        const longer = word1.length > word2.length ? word1 : word2;
        const shorter = word1.length > word2.length ? word2 : word1;
        
        if (longer.length < 4) return false; // Too short for fuzzy matching
        
        const similarity = (longer.length - this.editDistance(longer, shorter)) / longer.length;
        return similarity >= 0.7;
    }

    // NEW: Clean label text
    cleanLabel(label) {
        if (!label) return '';
        
        // Remove common prefixes/suffixes and symbols
        return label
            .replace(/[^a-zA-Z0-9\s]/g, ' ') // Replace symbols with spaces
            .replace(/\b(please|enter|your|select|choose|type|input)\b/gi, '') // Remove common words
            .replace(/\s+/g, ' ') // Collapse multiple spaces
            .trim();
    }

    areLabelsSimilar(label1, label2) {
        const commonWords = ['field', 'input', 'enter', 'your', 'please', 'select'];
        const cleanLabel1 = label1.split(' ').filter(word => !commonWords.includes(word)).join(' ');
        const cleanLabel2 = label2.split(' ').filter(word => !commonWords.includes(word)).join(' ');
        
        return cleanLabel1.includes(cleanLabel2) || cleanLabel2.includes(cleanLabel1);
    }

    async autoDetectAndFill() {
        if (!this.isEnabled || !this.settings.isEnabled) return;
        
        console.log('Magic Fill: Starting auto-fill process');
        console.log('Magic Fill: Active Profile:', this.activeProfile);
        
        const inputs = document.querySelectorAll('input[type="text"], input[type="email"], input[type="number"], input[type="tel"], input[type="password"], input:not([type])');
        
        console.log('Magic Fill: Found', inputs.length, 'inputs on page');
        
        for (const input of inputs) {
            // Skip if already filled and respect user edits
            if (this.settings.respectUserEdits && input.value.trim()) {
                console.log('Magic Fill: Skipping already filled field:', input.name || input.id);
                continue;
            }
            
            // Skip if field has data-magic-fill="user-edited"
            if (input.dataset.magicFill === 'user-edited') {
                console.log('Magic Fill: Skipping user-edited field:', input.name || input.id);
                continue;
            }
            
            const fieldInfo = this.detectFieldFromInput(input);
            if (!fieldInfo) continue;
            
            // Skip optional fields if setting is disabled
            if (fieldInfo.isOptional && !this.settings.fillOptionalFields) {
                console.log('Magic Fill: Skipping optional field:', fieldInfo.label);
                continue;
            }
            
            const fillValue = await this.getSmartFillValue(fieldInfo.type, fieldInfo.otpLength, fieldInfo.label, input);
            
            if (fillValue) {
                console.log('Magic Fill: Filling field', fieldInfo.label, 'with value:', fillValue);
                this.attemptAutoFill(input, fillValue);
            } else {
                console.log('Magic Fill: No value found for field:', fieldInfo.label);
            }
        }
    }

    getFieldLabel(input) {
        // Try to find associated label
        if (input.id) {
            const label = document.querySelector(`label[for="${input.id}"]`);
            if (label) return label.textContent.trim();
        }
        
        // Check parent for label
        const parent = input.closest('div, fieldset, form');
        if (parent) {
            const label = parent.querySelector('label');
            if (label && !label.htmlFor) return label.textContent.trim();
        }
        
        // Check previous sibling for label
        let prev = input.previousElementSibling;
        while (prev) {
            if (prev.tagName === 'LABEL') {
                return prev.textContent.trim();
            }
            prev = prev.previousElementSibling;
        }
        
        return input.placeholder || input.name || input.id || '';
    }

    isOptionalField(input) {
        const label = this.getFieldLabel(input);
        return !input.required && 
               !label.includes('*') && 
               !label.toLowerCase().includes('required');
    }

    attemptAutoFill(input, value) {
        if (!input || !value) return;
        
        try {
            // Set the value
            const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
            nativeInputValueSetter.call(input, value);
            
            // Trigger events for React and other frameworks
            const events = [new Event('input', { bubbles: true }), new Event('change', { bubbles: true })];
            events.forEach(event => input.dispatchEvent(event));
            
            // Add visual feedback
            input.classList.add('magic-fill-highlight');
            input.dataset.magicFill = 'filled';
            
            setTimeout(() => {
                input.classList.remove('magic-fill-highlight');
            }, 2000);
            
            // Mark as user-edited on manual change
            const markAsEdited = () => {
                input.dataset.magicFill = 'user-edited';
                input.removeEventListener('input', markAsEdited);
            };
            input.addEventListener('input', markAsEdited, { once: true });
        } catch (error) {
            console.log('Error filling input:', error);
        }
    }

    setupPageMonitoring() {
        // Monitor for new inputs added to the page
        if (this.pageObserver) return;
        
        this.pageObserver = new MutationObserver((mutations) => {
            let hasNewInputs = false;
            
            mutations.forEach(mutation => {
                mutation.addedNodes.forEach(node => {
                    if (node.nodeType === 1) { // Element node
                        if (node.tagName === 'INPUT' || node.querySelector?.('input')) {
                            hasNewInputs = true;
                        }
                    }
                });
            });
            
            if (hasNewInputs) {
                setTimeout(() => this.autoDetectAndFill(), 200);
            }
        });
        
        this.pageObserver.observe(document.body, {
            childList: true,
            subtree: true
        });
        
        // Monitor URL changes for SPA navigation
        let currentUrl = window.location.href;
        setInterval(() => {
            if (window.location.href !== currentUrl) {
                currentUrl = window.location.href;
                setTimeout(() => this.autoDetectAndFill(), 1000);
            }
        }, 2000);
    }

    addVisualFeedback() {
        // Inject CSS for visual feedback
        if (document.getElementById('magic-fill-styles')) return;
        
        const style = document.createElement('style');
        style.id = 'magic-fill-styles';
        style.textContent = `
            .magic-fill-highlight {
                animation: magicFillPulse 2s ease-in-out !important;
                border-color: #8b5cf6 !important;
                box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.1) !important;
            }
            
            @keyframes magicFillPulse {
                0% { 
                    box-shadow: 0 0 0 0 rgba(139, 92, 246, 0.4) !important; 
                }
                50% { 
                    box-shadow: 0 0 0 8px rgba(139, 92, 246, 0.1) !important; 
                }
                100% { 
                    box-shadow: 0 0 0 0 rgba(139, 92, 246, 0) !important; 
                }
            }
            
            input[data-magic-fill="filled"] {
                border-color: #10b981 !important;
                box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.1) !important;
            }
        `;
        
        document.head.appendChild(style);
    }

    destroy() {
        if (this.pageObserver) {
            this.pageObserver.disconnect();
            this.pageObserver = null;
        }
        if (this.clipboardInterval) {
            clearInterval(this.clipboardInterval);
            this.clipboardInterval = null;
        }
        this.monitoringClipboard = false;
        this.initialized = false;
    }

    async reload() {
        this.destroy();
        this.initialized = false;
        await this.init();
    }
}

// Initialize the extension
let magicFillInstance = null;

// Handle messages from popup/background
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    const handleMessage = async () => {
        try {
            if (request.action === 'ping') {
                return { success: true, active: !!magicFillInstance };
            }
            
            if (request.action === 'getStatus') {
                return { active: !!magicFillInstance };
            }
            
            if (request.action === 'triggerFill') {
                if (magicFillInstance) {
                    magicFillInstance.autoDetectAndFill();
                }
                return { success: true };
            }
            
            if (request.action === 'reload') {
                if (magicFillInstance) {
                    await magicFillInstance.reload();
                } else {
                    magicFillInstance = new MagicFillExtension();
                }
                return { success: true };
            }
            
            if (request.action === 'debugFill') {
                if (magicFillInstance && request.profile) {
                    magicFillInstance.activeProfile = request.profile;
                    magicFillInstance.autoDetectAndFill();
                }
                return { success: true };
            }
            
            return { success: false };
        } catch (error) {
            return { success: false, error: error.message };
        }
    };

    handleMessage().then(sendResponse);
    return true;
});

// Initialize on load
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        magicFillInstance = new MagicFillExtension();
    });
} else {
    magicFillInstance = new MagicFillExtension();
}