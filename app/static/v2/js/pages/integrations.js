/**
 * V2 integrations.js - Google Sheets Live Health, Secure Credential Management & Missed Leads Recovery
 */

let currentSheetsState = null;

document.addEventListener('DOMContentLoaded', async () => {
    await window.appShell.mount({
        activePage: 'integrations',
        pageTitle: 'Google Sheets Integration',
        pageSubtitle: 'Live Lead Sync Health, Encrypted Credentials & Missed-Lead Recovery',
        headerActionsHtml: `
            <button class="v2-btn v2-btn-secondary v2-btn-sm" id="btn-header-recheck" onclick="refreshAll(true)">
                <span>🔄</span>
                <span>Verify Live Now</span>
            </button>
        `
    });

    await refreshAll(false);
});

async function refreshAll(forceCheck = false) {
    const btn = document.getElementById('btn-header-recheck');
    if (btn && forceCheck) {
        btn.disabled = true;
        btn.innerHTML = '<span>⏳</span><span>Checking...</span>';
    }
    try {
        await Promise.all([
            loadSheetsStatus(forceCheck),
            loadMissedLeads()
        ]);
    } finally {
        if (btn && forceCheck) {
            btn.disabled = false;
            btn.innerHTML = '<span>🔄</span><span>Verify Live Now</span>';
        }
    }
}

function escapeHtml(str) {
    if (typeof window.escapeHtml === 'function') {
        return window.escapeHtml(str);
    }
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function sourceLabel(src) {
    const map = {
        portal_db: 'Portal Database (Encrypted)',
        env_json: 'Server Environment (.env)',
        local_file: 'Server JSON File (Fallback)',
        unconfigured: 'Not Configured',
        draft: 'Unsaved Draft'
    };
    return map[src] || src || '—';
}

async function loadSheetsStatus(force = false) {
    try {
        const url = force
            ? '/api/v1/integrations/google-sheets/status?force=true'
            : '/api/v1/integrations/google-sheets/status';
        const data = await window.apiClient.get(url);
        currentSheetsState = data;
        renderSheetsStatus(data);
        if (window.appShell && typeof window.appShell.applySheetsStatusUI === 'function') {
            window.appShell.applySheetsStatusUI(data);
        }
    } catch (err) {
        if (typeof window.showToast === 'function') {
            window.showToast(`Failed to load Google Sheets status: ${err.message}`, 'error');
        }
    }
}

function renderSheetsStatus(data) {
    const statusEl = document.getElementById('kpi-conn-status');
    const subEl = document.getElementById('kpi-conn-sub');
    const errBanner = document.getElementById('sheets-error-banner');
    const errTitle = document.getElementById('sheets-error-title');
    const errDetail = document.getElementById('sheets-error-detail');

    const st = data.status || 'unconfigured';
    if (st === 'connected' && data.live) {
        statusEl.textContent = '🟢 Live & Writable';
        statusEl.style.color = 'var(--v2-emerald)';
        subEl.textContent = 'Editor write access verified with Google API';
        errBanner.style.display = 'none';
    } else if (st === 'disabled') {
        statusEl.textContent = '⏸️ Paused';
        statusEl.style.color = 'var(--v2-amber, #d97706)';
        subEl.textContent = 'Sync is disabled — pressed-1 leads stay safely in DB';
        errBanner.style.display = 'flex';
        errTitle.textContent = 'Google Sheets Sync Is Disabled';
        errDetail.textContent = data.error || 'Enable live sync below to resume automatic lead uploads.';
    } else if (st === 'unconfigured') {
        statusEl.textContent = '🟡 Not Configured';
        statusEl.style.color = 'var(--v2-amber, #d97706)';
        subEl.textContent = 'Upload Service Account JSON & link a Sheet below';
        errBanner.style.display = 'flex';
        errTitle.textContent = 'Google Sheets Not Configured Yet';
        errDetail.textContent = data.error || 'Add a Service Account JSON key and target Google Sheet URL below.';
    } else {
        statusEl.textContent = '🔴 Disconnected';
        statusEl.style.color = 'var(--v2-rose)';
        subEl.textContent = 'Failed Google API or permission check';
        errBanner.style.display = 'flex';
        errTitle.textContent = 'Google Sheets Connection Error';
        errDetail.textContent = data.error || 'Unable to connect to Google Sheets.';
    }

    // Target sheet KPI
    const sheetNameEl = document.getElementById('kpi-sheet-name');
    const sheetTabEl = document.getElementById('kpi-sheet-tab');
    sheetNameEl.textContent = data.spreadsheet_title || data.spreadsheet_id || 'No Sheet Linked';
    sheetTabEl.textContent = `Tab: ${data.worksheet_name || 'First Worksheet (default)'}`;

    // Open Sheet link
    const openBtn = document.getElementById('btn-open-sheet');
    if (openBtn) {
        if (data.spreadsheet_url) {
            openBtn.href = data.spreadsheet_url;
            openBtn.style.display = 'inline-flex';
        } else {
            openBtn.style.display = 'none';
        }
    }

    // Summary counts
    const summary = data.sync_summary || {};
    const synced = summary.synced || 0;
    const total = summary.total_interested || 0;
    const missed = summary.missed_count || 0;
    const legacy = summary.legacy_untracked || 0;

    document.getElementById('kpi-synced-count').textContent = synced.toLocaleString();
    document.getElementById('kpi-total-interested').textContent = `${total.toLocaleString()} total`;
    document.getElementById('kpi-legacy-sub').textContent = legacy > 0
        ? `${legacy.toLocaleString()} older pre-tracking lead(s) can be audited`
        : 'Confirmed uploaded to Google Sheets';

    document.getElementById('kpi-missed-count').textContent = missed.toLocaleString();
    const missedBadge = document.getElementById('kpi-missed-badge');
    if (missed > 0) {
        missedBadge.textContent = 'Action Needed';
        missedBadge.className = 'kpi-badge amber';
        document.getElementById('kpi-missed-count').style.color = 'var(--v2-rose)';
    } else {
        missedBadge.textContent = 'All Clear';
        missedBadge.className = 'kpi-badge emerald';
        document.getElementById('kpi-missed-count').style.color = 'var(--v2-emerald)';
    }

    // Toggle legacy audit button label & dismiss button
    const legacyLabel = document.getElementById('reconcile-legacy-label');
    if (legacyLabel) {
        legacyLabel.textContent = legacy > 0 ? `Audit ${legacy} Legacy Leads` : 'Audit Legacy Leads';
    }
    const dismissAllBtn = document.getElementById('btn-dismiss-all');
    if (dismissAllBtn) {
        dismissAllBtn.style.display = missed > 0 ? 'inline-flex' : 'none';
    }
    const skipRow = document.getElementById('skip-missed-switch-row');
    if (skipRow) {
        skipRow.style.display = missed > 0 ? 'block' : 'none';
    }

    // Populate metadata card
    document.getElementById('meta-service-email').textContent = data.service_account_email || 'Not configured';
    document.getElementById('meta-config-source').textContent = sourceLabel(data.config_source);
    document.getElementById('meta-project-id').textContent = data.project_id || '—';
    document.getElementById('meta-key-id').textContent = data.private_key_id_masked || '—';
    document.getElementById('meta-writable').textContent = data.writable ? '✅ Verified Editor' : (data.live ? '⚠️ Read-Only' : '—');
    document.getElementById('meta-last-checked').textContent = data.last_checked_at ? formatPKTime(data.last_checked_at) : '—';
    document.getElementById('meta-updated-by').textContent = data.updated_by
        ? `${data.updated_by} (${formatPKTime(data.updated_at)})`
        : 'Server Default';

    // Populate form inputs cleanly (never touch password/JSON textarea unless empty)
    document.getElementById('cfg-enabled').checked = data.enabled !== false;
    document.getElementById('cfg-auto-retry').checked = data.auto_retry_enabled !== false;

    const targetInput = document.getElementById('cfg-spreadsheet-target');
    if (!targetInput.value) {
        targetInput.value = data.spreadsheet_url || data.spreadsheet_id || data.spreadsheet_title || '';
    }
    const wsInput = document.getElementById('cfg-worksheet-name');
    if (!wsInput.value && data.worksheet_name) {
        wsInput.value = data.worksheet_name;
    }

    const hintEl = document.getElementById('cfg-creds-saved-hint');
    if (data.has_credentials) {
        hintEl.style.display = 'block';
        hintEl.textContent = `🔒 Credentials active (${sourceLabel(data.config_source)}, key ${data.private_key_id_masked || '***'}). Leave blank to keep existing key, or upload/paste a new JSON to replace.`;
    } else {
        hintEl.style.display = 'none';
    }
}

function handleJsonFileUpload(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        const text = e.target.result;
        try {
            const parsed = JSON.parse(text);
            if (parsed.type !== 'service_account' || !parsed.client_email || !parsed.private_key) {
                window.showToast('File is valid JSON, but does not look like a Google Service Account key.', 'warning');
            } else {
                window.showToast(`Loaded key for ${parsed.client_email}. Click Test or Save to apply.`, 'success');
            }
            document.getElementById('cfg-credentials-json').value = text;
        } catch (err) {
            window.showToast(`Invalid JSON file: ${err.message}`, 'error');
        }
    };
    reader.readAsText(file);
}

async function handleTestConnection(useDraft = true) {
    if (!window.rbac.checkPermission('test Google Sheets connection')) return;

    const btn = document.getElementById('btn-test-draft');
    btn.disabled = true;
    btn.setAttribute('data-busy', '1');
    btn.innerHTML = '<span>⏳</span><span>Testing...</span>';

    try {
        const body = {};
        if (useDraft) {
            const rawJson = document.getElementById('cfg-credentials-json').value.trim();
            const target = document.getElementById('cfg-spreadsheet-target').value.trim();
            const ws = document.getElementById('cfg-worksheet-name').value.trim();
            if (rawJson) body.credentials_json = rawJson;
            if (target) body.spreadsheet_target = target;
            if (ws) body.worksheet_name = ws;
        }

        const res = await window.apiClient.post('/api/v1/integrations/google-sheets/test', body);
        if (res.live && res.writable) {
            window.showToast(`✅ Connected to "${res.spreadsheet_title}" [${res.worksheet_name}] with Editor access!`, 'success');
        } else {
            window.showToast(`❌ Connection failed: ${res.error || 'Unknown error'}`, 'error');
        }
        if (!Object.keys(body).length) {
            await loadSheetsStatus(false);
        }
    } catch (err) {
        window.showToast(`Test failed: ${err.message}`, 'error');
    } finally {
        btn.removeAttribute('data-busy');
        btn.disabled = false;
        btn.innerHTML = '<span>🧪</span><span>Test Connection</span>';
    }
}

async function handleSaveConfig(event) {
    event.preventDefault();
    if (!window.rbac.checkPermission('update Google Sheets configuration')) return;

    const btn = document.getElementById('btn-save-config');
    btn.disabled = true;
    btn.setAttribute('data-busy', '1');
    btn.innerHTML = '<span>⏳</span><span>Saving &amp; Verifying...</span>';

    try {
        const rawJson = document.getElementById('cfg-credentials-json').value.trim();
        const payload = {
            enabled: document.getElementById('cfg-enabled').checked,
            auto_retry_enabled: document.getElementById('cfg-auto-retry').checked,
            spreadsheet_target: document.getElementById('cfg-spreadsheet-target').value.trim(),
            worksheet_name: document.getElementById('cfg-worksheet-name').value.trim(),
            skip_existing_missed_on_switch: document.getElementById('cfg-skip-missed').checked,
        };
        if (rawJson) {
            payload.credentials_json = rawJson;
        }

        const res = await window.apiClient.put('/api/v1/integrations/google-sheets/config', payload);

        // Clear textarea after saving encrypted credentials so secret doesn't sit in DOM
        document.getElementById('cfg-credentials-json').value = '';
        document.getElementById('cfg-skip-missed').checked = false;

        renderSheetsStatus(res);
        if (window.appShell && typeof window.appShell.applySheetsStatusUI === 'function') {
            window.appShell.applySheetsStatusUI(res);
        }
        await loadMissedLeads();

        if (res.live) {
            window.showToast(`✅ Saved & connected live to "${res.spreadsheet_title}"!`, 'success');
        } else if (!res.enabled) {
            window.showToast('Google Sheets sync has been paused.', 'info');
        } else {
            window.showToast(`Settings saved, but connection check reported: ${res.error}`, 'warning');
        }
    } catch (err) {
        window.showToast(`Failed to save configuration: ${err.message}`, 'error');
    } finally {
        btn.removeAttribute('data-busy');
        btn.disabled = false;
        btn.innerHTML = '<span>💾</span><span>Save &amp; Activate</span>';
    }
}

async function loadMissedLeads() {
    const tbody = document.getElementById('missed-leads-tbody');
    try {
        const data = await window.apiClient.get('/api/v1/integrations/google-sheets/missed-leads?page=1&page_size=100');
        const leads = data.leads || [];
        if (!leads.length) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" style="text-align: center; padding: 2.25rem; color: var(--v2-emerald); font-weight: 600;">
                        ✅ Zero missed leads! All tracked Pressed-1 interested leads are safely synced.
                    </td>
                </tr>
            `;
            return;
        }

        const isAdmin = window.rbac.isAdmin();
        tbody.innerHTML = leads.map((lead) => {
            const st = lead.sheet_sync_status || 'pending';
            const badgeClass = st === 'failed' ? 'status-pill declined' : 'status-pill busy';
            const statusText = st === 'failed'
                ? `Failed (${lead.sheet_sync_attempts}x)`
                : `Pending (${lead.sheet_sync_attempts}x)`;

            return `
                <tr>
                    <td>
                        <div style="font-weight: 600; color: var(--v2-text-primary);">${escapeHtml(lead.candidate_name)}</div>
                        <div style="font-size: 0.74rem; color: var(--v2-text-muted);">S/O: ${escapeHtml(lead.father_name)}</div>
                    </td>
                    <td style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 600;">
                        ${escapeHtml(lead.mobile_number)}
                    </td>
                    <td>
                        <div>${escapeHtml(lead.college_name)}</div>
                        <div style="font-size: 0.74rem; color: var(--v2-text-muted);">Ext ${escapeHtml(lead.extension_used)}</div>
                    </td>
                    <td style="font-size: 0.8rem;">${formatPKTime(lead.updated_at || lead.created_at)}</td>
                    <td><span class="${badgeClass}">${statusText}</span></td>
                    <td style="max-width: 280px; font-size: 0.78rem; color: var(--v2-rose); word-break: break-word;">
                        ${escapeHtml(lead.sheet_sync_error || 'Awaiting sync')}
                    </td>
                    <td style="text-align: right; white-space: nowrap;">
                        ${isAdmin ? `
                            <button class="v2-btn v2-btn-primary v2-btn-sm" data-role="admin" onclick="handleRetryMissed(['${escapeHtml(lead.call_id)}'])">Retry</button>
                            <button class="v2-btn v2-btn-secondary v2-btn-sm" data-role="admin" onclick="handleDismissMissed(['${escapeHtml(lead.call_id)}'])">Dismiss</button>
                        ` : `<span style="font-size: 0.75rem; color: var(--v2-text-muted);">Admin only</span>`}
                    </td>
                </tr>
            `;
        }).join('');
    } catch (err) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align: center; padding: 2rem; color: var(--v2-rose);">
                    Failed to load missed leads: ${escapeHtml(err.message)}
                </td>
            </tr>
        `;
    }
}

async function handleRetryMissed(callIds) {
    if (!window.rbac.checkPermission('retry missed leads')) return;

    const btn = document.getElementById('btn-sync-all-missed');
    if (btn && !callIds) {
        btn.disabled = true;
        btn.setAttribute('data-busy', '1');
        btn.innerHTML = '<span>⏳</span><span>Syncing...</span>';
    }
    try {
        const body = callIds ? { call_ids: callIds } : {};
        const res = await window.apiClient.post('/api/v1/integrations/google-sheets/retry-missed', body);
        if (res.error) {
            window.showToast(`Sync halted: ${res.error}`, 'error');
        } else {
            const parts = [];
            if (res.synced) parts.push(`${res.synced} uploaded`);
            if (res.already_in_sheet) parts.push(`${res.already_in_sheet} already in sheet (no duplicate)`);
            if (res.failed) parts.push(`${res.failed} still failed`);
            const msg = parts.length ? parts.join(', ') : 'No pending leads to sync.';
            window.showToast(`📊 Sync complete: ${msg}`, res.failed ? 'warning' : 'success');
        }
        await refreshAll(false);
    } catch (err) {
        window.showToast(`Retry failed: ${err.message}`, 'error');
    } finally {
        if (btn && !callIds) {
            btn.removeAttribute('data-busy');
            btn.disabled = false;
            btn.innerHTML = '<span>🔄</span><span>Sync Missed Leads Now</span>';
        }
    }
}

async function handleDismissMissed(callIds) {
    if (!window.rbac.checkPermission('dismiss missed leads')) return;
    try {
        const body = callIds ? { call_ids: callIds } : {};
        const res = await window.apiClient.post('/api/v1/integrations/google-sheets/dismiss-missed', body);
        window.showToast(`Dismissed ${res.dismissed} lead(s) from retry queue.`, 'info');
        await refreshAll(false);
    } catch (err) {
        window.showToast(`Dismiss failed: ${err.message}`, 'error');
    }
}

async function handleReconcileLegacy() {
    if (!window.rbac.checkPermission('audit legacy leads against Google Sheets')) return;

    const btn = document.getElementById('btn-reconcile-legacy');
    btn.disabled = true;
    btn.setAttribute('data-busy', '1');
    btn.innerHTML = '<span>⏳</span><span>Auditing Sheet...</span>';
    try {
        const res = await window.apiClient.post('/api/v1/integrations/google-sheets/reconcile-legacy', {});
        window.showToast(
            `🔍 Audit complete: ${res.already_in_sheet} verified in sheet, ${res.missing_flagged} missing lead(s) flagged below.`,
            res.missing_flagged > 0 ? 'warning' : 'success'
        );
        await refreshAll(false);
    } catch (err) {
        window.showToast(`Audit failed: ${err.message}`, 'error');
    } finally {
        btn.removeAttribute('data-busy');
        btn.disabled = false;
        btn.innerHTML = '<span>🔍</span><span id="reconcile-legacy-label">Audit Legacy Leads</span>';
        if (currentSheetsState) renderSheetsStatus(currentSheetsState);
    }
}

function copyServiceEmail() {
    const email = document.getElementById('meta-service-email').textContent.trim();
    if (!email || email === 'Not configured') {
        window.showToast('No service account email configured yet.', 'warning');
        return;
    }
    navigator.clipboard.writeText(email).then(() => {
        window.showToast(`Copied: ${email}`, 'success');
    }).catch(() => {
        window.showToast('Could not copy to clipboard automatically.', 'warning');
    });
}
