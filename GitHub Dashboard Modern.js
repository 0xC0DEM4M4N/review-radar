#!/usr/bin/env node
/**
 * GitHub Actions Job Dashboard - Modern Design
 * Shows individual job details from workflow runs
 */

const http = require('http');
const https = require('https');

const PORT = process.env.PORT || 3000;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const REPO = process.argv[2] || 'keyloop-platform/saleshub';

const httpsAgent = new https.Agent({
  rejectUnauthorized: process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '0'
});

if (!GITHUB_TOKEN) {
  console.error('❌ GITHUB_TOKEN not set');
  process.exit(1);
}

console.log(`📦 ${REPO}`);

class GitHubAPI {
  constructor(token) {
    this.token = token;
  }

  async request(path) {
    return new Promise((resolve, reject) => {
      const options = {
        hostname: 'api.github.com',
        path: path,
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${this.token}`,
          'Accept': 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'GitHub-Dashboard'
        },
        agent: httpsAgent
      };

      https.request(options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(new Error(`Parse error`));
          }
        });
      }).on('error', reject).end();
    });
  }

  async getWorkflowRuns(repo, branch = null, limit = 10) {
    let path = `/repos/${repo}/actions/runs?per_page=${limit}`;
    if (branch) path += `&branch=${branch}`;
    return this.request(path);
  }

  async getRunJobs(repo, runId) {
    return this.request(`/repos/${repo}/actions/runs/${runId}/jobs`);
  }

  async getPullRequests(repo, limit = 100) {
    return this.request(`/repos/${repo}/pulls?state=open&per_page=${limit}`);
  }
}

function formatTime(isoString) {
  const date = new Date(isoString);
  const now = new Date();
  const diff = now - date;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (minutes < 60) return `${minutes}m`;
  if (hours < 24) return `${hours}h`;
  if (days < 30) return `${days}d`;
  return `${Math.floor(days / 7)}w`;
}

function getJobDuration(job) {
  if (!job.started_at || !job.completed_at) return null;
  const start = new Date(job.started_at);
  const end = new Date(job.completed_at);
  const seconds = Math.floor((end - start) / 1000);
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  return `${hours}h ${mins % 60}m`;
}

function escapeHtml(text) {
  if (!text) return '';
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
  return text.replace(/[&<>"']/g, m => map[m]);
}

async function getMainBranchData(gh, repo) {
  try {
    const data = await gh.getWorkflowRuns(repo, 'main', 5);
    if (!data.workflow_runs || data.workflow_runs.length === 0) {
      return null;
    }

    const latestRun = data.workflow_runs[0];
    let jobs = [];

    try {
      const jobsData = await gh.getRunJobs(repo, latestRun.id);
      jobs = jobsData.jobs || [];
    } catch (e) {
      console.warn('Could not fetch jobs');
    }

    return {
      name: latestRun.name,
      status: latestRun.status,
      conclusion: latestRun.conclusion,
      run_number: latestRun.run_number,
      head_branch: latestRun.head_branch,
      head_sha: latestRun.head_sha,
      head_commit: { message: latestRun.head_commit?.message || '' },
      run_started_at: latestRun.run_started_at,
      html_url: latestRun.html_url,
      jobs: jobs
    };
  } catch (error) {
    console.error(`Main branch error: ${error.message}`);
    return null;
  }
}

async function getPRData(gh, repo) {
  try {
    const prsData = await gh.getPullRequests(repo, 50);
    if (!prsData || prsData.length === 0) return [];

    const allRunsData = await gh.getWorkflowRuns(repo, null, 100);
    const allRuns = allRunsData.workflow_runs || [];

    const prWorkflows = [];

    for (const pr of prsData) {
      const prBranch = pr.head.ref;
      const matchingRun = allRuns.find(run => run.head_ref === prBranch);

      if (matchingRun) {
        let jobs = [];
        try {
          const jobsData = await gh.getRunJobs(repo, matchingRun.id);
          jobs = jobsData.jobs || [];
        } catch (e) {
          // Silently continue
        }

        prWorkflows.push({
          name: matchingRun.name,
          conclusion: matchingRun.conclusion,
          run_number: matchingRun.run_number,
          head_branch: matchingRun.head_ref,
          head_sha: matchingRun.head_sha,
          head_commit: { message: matchingRun.head_commit?.message || '' },
          run_started_at: matchingRun.run_started_at,
          html_url: matchingRun.html_url,
          pr_number: pr.number,
          pr_title: pr.title,
          pr_author: pr.user.login,
          jobs: jobs
        });
      }
    }

    return prWorkflows;
  } catch (error) {
    console.error(`PR error: ${error.message}`);
    return [];
  }
}

function renderJob(job, runUrl) {
  const conclusion = job.conclusion || job.status;
  const isSuccess = conclusion === 'success';
  const isSkipped = conclusion === 'skipped';
  
  let statusColor = '#10b981';
  let statusText = 'Passed';
  let statusIcon = '✓';
  
  if (isSkipped) {
    statusColor = '#9ca3af';
    statusText = 'Skipped';
    statusIcon = '○';
  } else if (!isSuccess) {
    statusColor = '#ef4444';
    statusText = 'Failed';
    statusIcon = '✕';
  }

  const duration = getJobDuration(job) || '—';
  const jobPath = `${runUrl}/job/${job.id}`;

  return `
    <div class="job-card">
      <div class="job-header">
        <div>
          <div class="job-name">${escapeHtml(job.name)}</div>
          <div class="job-meta"><a href="${jobPath}" target="_blank" class="link">Details</a></div>
        </div>
        <div style="text-align: right;">
          <div class="status-badge" style="background: ${statusColor};">
            <span class="status-icon">${statusIcon}</span> ${statusText}
          </div>
          <div class="job-duration">${duration}</div>
        </div>
      </div>
    </div>
  `;
}

function renderMainBranch(data) {
  if (!data) {
    return `
      <div class="section">
        <div class="section-header">
          <h2>Main Branch</h2>
        </div>
        <div class="empty-state">
          <p>No workflow runs found</p>
        </div>
      </div>
    `;
  }

  const isSuccess = data.conclusion === 'success';
  const statusColor = isSuccess ? '#10b981' : '#ef4444';
  const statusText = isSuccess ? 'Passing' : 'Failing';
  const statusIcon = isSuccess ? '✓' : '✕';

  const jobsHtml = data.jobs.map(job => renderJob(job, data.html_url)).join('');

  return `
    <div class="section">
      <div class="section-header">
        <h2>Main Branch</h2>
        <div class="status-badge" style="background: ${statusColor};">
          <span class="status-icon">${statusIcon}</span> ${statusText}
        </div>
      </div>
      
      <div class="run-header">
        <div>
          <div class="run-name">${escapeHtml(data.name)}</div>
          <div class="run-meta">Run #${data.run_number} • <a href="${data.html_url}" target="_blank" class="link">View workflow</a></div>
        </div>
        <div class="run-time">${formatTime(data.run_started_at)} ago</div>
      </div>
      
      <div class="jobs-container">
        ${jobsHtml}
      </div>
    </div>
  `;
}

function renderPRs(prs) {
  if (!prs || prs.length === 0) {
    return `
      <div class="section">
        <div class="section-header">
          <h2>Pull Requests</h2>
        </div>
        <div class="empty-state">
          <p>No open pull requests</p>
        </div>
      </div>
    `;
  }

  const prsHtml = prs.map(pr => {
    const isSuccess = pr.conclusion === 'success';
    const statusColor = isSuccess ? '#10b981' : '#ef4444';
    const statusText = isSuccess ? 'Passing' : 'Failing';
    const statusIcon = isSuccess ? '✓' : '✕';

    const jobsHtml = pr.jobs.map(job => renderJob(job, pr.html_url)).join('');

    return `
      <div class="pr-item">
        <div class="pr-header">
          <div>
            <div class="pr-title">
              <a href="https://github.com/${escapeHtml(pr.pr_author)}" target="_blank" class="author-link">@${escapeHtml(pr.pr_author)}</a>
              <span class="separator">•</span>
              <a href="https://github.com/keyloop-platform/saleshub/pull/${pr.pr_number}" target="_blank" class="pr-link">#${pr.pr_number}</a>
            </div>
            <div class="pr-name">${escapeHtml(pr.pr_title)}</div>
            <div class="run-meta">${escapeHtml(pr.name)} #${pr.run_number} • <a href="${pr.html_url}" target="_blank" class="link">View workflow</a></div>
          </div>
          <div style="text-align: right;">
            <div class="status-badge" style="background: ${statusColor}; margin-bottom: 8px;">
              <span class="status-icon">${statusIcon}</span> ${statusText}
            </div>
            <div class="run-time">${formatTime(pr.run_started_at)} ago</div>
          </div>
        </div>
        
        <div class="jobs-container">
          ${jobsHtml}
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="section">
      <div class="section-header">
        <h2>Pull Requests <span class="count">${prs.length}</span></h2>
      </div>
      ${prsHtml}
    </div>
  `;
}

function renderHTML(mainData, prData, repo) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Workflow Dashboard</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html { color-scheme: light dark; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Helvetica Neue', sans-serif;
      background: #f9fafb;
      color: #111827;
      line-height: 1.6;
    }
    @media (prefers-color-scheme: dark) {
      body { background: #0f172a; color: #f1f5f9; }
    }
    .container {
      max-width: 900px;
      margin: 0 auto;
      padding: 20px;
    }
    header {
      margin-bottom: 32px;
      padding-bottom: 20px;
      border-bottom: 1px solid #e5e7eb;
    }
    @media (prefers-color-scheme: dark) {
      header { border-bottom-color: #374151; }
    }
    h1 { font-size: 28px; font-weight: 700; margin-bottom: 4px; letter-spacing: -0.5px; }
    .header-subtitle { font-size: 14px; color: #6b7280; font-weight: 400; }
    @media (prefers-color-scheme: dark) {
      .header-subtitle { color: #9ca3af; }
    }
    .repo-name { font-family: 'Monaco', 'Courier New', monospace; color: #3b82f6; font-weight: 500; }
    .section { margin-bottom: 32px; }
    .section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 16px;
      gap: 12px;
    }
    .section-header h2 { font-size: 18px; font-weight: 600; display: flex; align-items: center; gap: 8px; }
    .count { font-weight: 400; color: #9ca3af; font-size: 16px; }
    @media (prefers-color-scheme: dark) {
      .count { color: #6b7280; }
    }
    .status-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 12px;
      border-radius: 6px;
      color: white;
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .status-icon { font-weight: 700; }
    .empty-state { padding: 32px 20px; text-align: center; color: #9ca3af; font-size: 14px; background: white; border: 1px solid #e5e7eb; border-radius: 8px; }
    @media (prefers-color-scheme: dark) {
      .empty-state { background: #1f2937; border-color: #374151; color: #d1d5db; }
    }
    .run-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding: 12px 0 16px 0;
      margin-bottom: 12px;
      border-bottom: 1px solid #e5e7eb;
    }
    @media (prefers-color-scheme: dark) {
      .run-header { border-bottom-color: #374151; }
    }
    .run-name { font-weight: 600; font-size: 15px; margin-bottom: 4px; }
    .run-meta { font-size: 13px; color: #6b7280; }
    @media (prefers-color-scheme: dark) {
      .run-meta { color: #9ca3af; }
    }
    .run-time { font-size: 13px; color: #9ca3af; white-space: nowrap; }
    @media (prefers-color-scheme: dark) {
      .run-time { color: #6b7280; }
    }
    .jobs-container { display: flex; flex-direction: column; gap: 8px; }
    .job-card {
      background: white;
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      padding: 12px;
    }
    @media (prefers-color-scheme: dark) {
      .job-card { background: #1f2937; border-color: #374151; }
    }
    .job-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
    }
    .job-name { font-weight: 500; font-size: 14px; margin-bottom: 2px; }
    .job-meta { font-size: 12px; color: #6b7280; }
    @media (prefers-color-scheme: dark) {
      .job-meta { color: #9ca3af; }
    }
    .job-duration { font-size: 12px; color: #9ca3af; margin-top: 2px; }
    @media (prefers-color-scheme: dark) {
      .job-duration { color: #6b7280; }
    }
    .pr-item {
      background: white;
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      padding: 16px;
      margin-bottom: 12px;
    }
    @media (prefers-color-scheme: dark) {
      .pr-item { background: #1f2937; border-color: #374151; }
    }
    .pr-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      margin-bottom: 12px;
      padding-bottom: 12px;
      border-bottom: 1px solid #f3f4f6;
    }
    @media (prefers-color-scheme: dark) {
      .pr-header { border-bottom-color: #374151; }
    }
    .pr-title { font-size: 14px; display: flex; align-items: center; gap: 4px; margin-bottom: 2px; }
    .separator { color: #9ca3af; }
    .author-link { color: #3b82f6; text-decoration: none; font-weight: 500; }
    .author-link:hover { text-decoration: underline; }
    .pr-link { color: #3b82f6; text-decoration: none; font-weight: 600; }
    .pr-link:hover { text-decoration: underline; }
    .pr-name { font-weight: 600; font-size: 15px; margin-bottom: 4px; }
    .link { color: #3b82f6; text-decoration: none; font-weight: 500; font-size: 13px; }
    .link:hover { text-decoration: underline; }
    .refresh-btn {
      position: fixed;
      bottom: 20px;
      right: 20px;
      padding: 8px 16px;
      background: #3b82f6;
      color: white;
      border: none;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      transition: all 0.2s;
      z-index: 1000;
    }
    .refresh-btn:hover { background: #2563eb; box-shadow: 0 6px 16px rgba(0, 0, 0, 0.2); }
    .refresh-btn:active { transform: scale(0.95); }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>Workflow Dashboard</h1>
      <div class="header-subtitle">
        <span class="repo-name">${escapeHtml(repo)}</span> • ${new Date().toLocaleTimeString()}
      </div>
    </header>
    
    ${renderMainBranch(mainData)}
    ${renderPRs(prData)}
  </div>
  
  <button class="refresh-btn" onclick="location.reload()">Refresh</button>
  
  <script>
    setInterval(() => { location.reload(); }, 30000);
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

  try {
    if (pathname === '/' || pathname === '') {
      const gh = new GitHubAPI(GITHUB_TOKEN);
      console.log(`\n🔄 Fetching...`);
      const mainData = await getMainBranchData(gh, REPO);
      const prData = await getPRData(gh, REPO);
      console.log(`✓ Done\n`);
      const html = renderHTML(mainData, prData, REPO);
      res.writeHead(200);
      res.end(html);
    } else {
      res.writeHead(404);
      res.end('Not found');
    }
  } catch (error) {
    const html = renderHTML(null, [], REPO);
    res.writeHead(500);
    res.end(html);
  }
});

server.listen(PORT, () => {
  console.log(`✅ http://localhost:${PORT}\n`);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} in use. Try: PORT=3001 node github-dashboard-modern.js`);
  }
  process.exit(1);
});

process.on('SIGINT', () => {
  console.log('\n👋 Stopped');
  process.exit(0);
});
