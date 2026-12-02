// Terminal interaction logic - Menu Navigation

// Queries available to run
const QUERIES = [
    {
        sql: 'SELECT * FROM users;',
        name: 'About',
        title: 'About',
        chartType: null
    },
    {
        sql: 'SELECT * FROM experience WHERE user_id = 1 ORDER BY start_date DESC;',
        name: 'Experience',
        title: 'Experience',
        chartType: 'experience',
        actualSql: 'SELECT company, role, start_date, end_date FROM experience WHERE user_id = 1 ORDER BY start_date DESC;',
        displayFormat: 'table'
    },
    {
        sql: 'SELECT * FROM education WHERE user_id = 1;',
        name: 'Education',
        title: 'Education',
        chartType: 'education',
        actualSql: 'SELECT school, degree, year FROM education WHERE user_id = 1;',
        displayFormat: 'table'
    },
    {
        sql: 'SELECT * FROM projects WHERE user_id = 1;',
        name: 'Projects',
        title: 'Projects',
        chartType: null,
        actualSql: 'SELECT name, description, url FROM projects WHERE user_id = 1;',
        displayFormat: 'table'
    },
    {
        sql: 'SELECT * FROM skills WHERE user_id = 1;',
        name: 'Skills',
        title: 'Skills',
        chartType: null,
        actualSql: 'SELECT category, name FROM skills WHERE user_id = 1 ORDER BY category;',
        displayFormat: 'pivot'
    },
    {
        sql: 'SELECT * FROM code_activity WHERE user_id = 1 ORDER BY week_start DESC;',
        name: 'Code',
        title: 'Code',
        chartType: null,
        displayFormat: 'code'
    },
    {
        sql: 'SELECT * FROM social_links WHERE user_id = 1;',
        name: 'Connect',
        title: 'Connect',
        chartType: null,
        actualSql: 'SELECT platform, url FROM social_links WHERE user_id = 1;',
        displayFormat: 'table'
    }
];

let selectedIndex = 0;
let currentChart = null;
let databasePromise;
let chartPromise;
let sectionVersion = 0;

const queryList = document.getElementById('query-list');
const resultsArea = document.getElementById('results-area');
const resultsPlaceholder = document.getElementById('results-placeholder');
const resultsContent = document.getElementById('results-content');
const profile = document.getElementById('profile');
const featuredProjects = document.getElementById('featured-projects');
const chartCanvas = document.getElementById('main-chart');
const chartArea = document.getElementById('chart-area');

function loadScript(url) {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = url;
        script.onload = resolve;
        script.onerror = () => {
            script.remove();
            reject(new Error('Script could not be loaded.'));
        };
        document.head.appendChild(script);
    });
}

function loadDatabase() {
    databasePromise ??= (typeof initSqlJs === 'function'
        ? Promise.resolve()
        : loadScript('https://sql.js.org/dist/sql-wasm.js'))
        .then(initDatabase)
        .catch(error => {
            databasePromise = undefined;
            throw error;
        });
    return databasePromise;
}

function setStatus(message) {
    resultsPlaceholder.textContent = message;
    resultsPlaceholder.hidden = !message;
}

function renderQueryList() {
    QUERIES.forEach(query => {
        const item = document.createElement('a');
        item.className = 'query-item';
        item.href = '#' + query.name.toLowerCase();
        item.setAttribute('aria-label', query.name);
        item.setAttribute('aria-controls', 'results-area');
        item.innerHTML = `
            <span class="query-main">
                <span class="query-name">${query.name}</span>
            </span>
            <code class="query-sql">${query.sql}</code>
        `;
        item.addEventListener('click', event => {
            if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey &&
                !event.altKey && location.hash === item.hash) {
                event.preventDefault();
                void renderSelection(true);
            }
        });
        queryList.appendChild(item);
    });
}

function renderFeaturedProjects() {
    const list = document.getElementById('featured-list');
    for (const project of PORTFOLIO_DATA.projects.filter(entry => entry.icon)) {
        const item = document.createElement('article');
        item.className = 'featured-project';
        const icon = document.createElement('img');
        icon.src = project.icon;
        icon.alt = '';
        icon.width = 40;
        icon.height = 40;
        const details = document.createElement('div');
        const name = document.createElement('a');
        name.href = project.url;
        name.textContent = project.name;
        const description = document.createElement('p');
        description.textContent = project.description;
        details.append(name, description);
        item.append(icon, details);
        list.appendChild(item);
    }
}

async function renderSelection(resetScroll = false) {
    const version = ++sectionVersion;
    const hash = location.hash.slice(1).toLowerCase();
    selectedIndex = Math.max(0, QUERIES.findIndex(query => query.name.toLowerCase() === hash));
    const query = QUERIES[selectedIndex];
    [...queryList.children].forEach((item, index) => {
        if (index === selectedIndex) item.setAttribute('aria-current', 'location');
        else item.removeAttribute('aria-current');
    });

    if (resetScroll) {
        resultsArea.scrollTop = 0;
        window.scrollTo(0, 0);
    }

    resultsContent.replaceChildren();
    profile.hidden = query.name !== 'About';
    featuredProjects.hidden = profile.hidden;
    updateChart(null);
    setStatus('');
    if (query.name === 'About') return;
    if (query.displayFormat === 'code') {
        await renderCodeSection();
        return;
    }

    setStatus('Loading ' + query.name.toLowerCase() + '…');
    try {
        await loadDatabase();
        if (version !== sectionVersion) return;
        const results = executeQuerySQL(query.actualSql || query.sql);
        if (results.error) throw new Error(results.error);
        resultsContent.appendChild(formatResults(results, query.title, query.displayFormat));
        setStatus('');
    } catch {
        if (version === sectionVersion) setStatus('Couldn’t load this section. Select it again to retry.');
        return;
    }

    if (query.chartType === 'experience') {
        chartPromise ??= loadScript('https://cdn.jsdelivr.net/npm/chart.js');
        try {
            await chartPromise;
        } catch {
            chartPromise = undefined;
            return;
        }
    }
    if (version === sectionVersion) updateChart(query.chartType);
}

// Execute SQL (renamed to avoid conflict with db.js)
function executeQuerySQL(sql) {
    try {
        const results = db.exec(sql);
        if (results.length === 0) {
            return { columns: [], values: [] };
        }
        return {
            columns: results[0].columns,
            values: results[0].values
        };
    } catch (error) {
        return { error: error.message };
    }
}

// Format query results
function formatResults(results, title, displayFormat) {
    const container = document.createElement('div');
    container.className = 'results-table';

    // Add title
    const titleEl = document.createElement('h1');
    titleEl.className = 'results-table-title';
    titleEl.textContent = title;
    container.appendChild(titleEl);

    if (results.values.length === 0) {
        container.innerHTML += '<div class="comment">(no results)</div>';
        return container;
    }

    const columns = results.columns;
    const values = results.values;

    if (displayFormat === 'table') {
        // Traditional table format
        const table = document.createElement('table');
        table.className = 'sql-table sql-table--' + title.toLowerCase();
        table.setAttribute('role', 'table');

        // Header row
        const thead = document.createElement('thead');
        thead.setAttribute('role', 'rowgroup');
        const headerRow = document.createElement('tr');
        headerRow.setAttribute('role', 'row');
        columns.forEach(col => {
            const th = document.createElement('th');
            th.textContent = col.replaceAll('_', ' ');
            th.scope = 'col';
            th.setAttribute('role', 'columnheader');
            headerRow.appendChild(th);
        });
        thead.appendChild(headerRow);
        table.appendChild(thead);

        // Data rows
        const tbody = document.createElement('tbody');
        tbody.setAttribute('role', 'rowgroup');
        values.forEach(row => {
            const tr = document.createElement('tr');
            tr.setAttribute('role', 'row');
            const projectIcon = title === 'Projects' &&
                PORTFOLIO_DATA.projects.find(project => project.name === row[0])?.icon;
            row.forEach((cell, index) => {
                const td = document.createElement('td');
                td.setAttribute('role', 'cell');
                td.dataset.column = columns[index];
                if (projectIcon && index === 0) {
                    const icon = document.createElement('img');
                    icon.className = 'project-icon';
                    icon.src = projectIcon;
                    icon.alt = '';
                    icon.width = 36;
                    icon.height = 36;
                    td.appendChild(icon);
                }
                const value = String(cell ?? '');
                if (value.startsWith('https://')) {
                    const link = document.createElement('a');
                    link.href = value;
                    link.target = '_blank';
                    link.rel = 'noopener';
                    const url = new URL(value);
                    link.textContent = url.hostname.replace(/^www\./, '') + url.pathname.replace(/\/$/, '');
                    td.appendChild(link);
                } else {
                    td.append(value);
                }
                tr.appendChild(td);
            });
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        container.appendChild(table);
    } else if (displayFormat === 'pivot') {
        // Pivot table format - group by first column (category)
        const categoryIndex = 0;
        const nameIndex = 1;
        const categories = {};

        // Group values by category
        values.forEach(row => {
            const category = row[categoryIndex];
            const name = row[nameIndex];
            if (!categories[category]) {
                categories[category] = [];
            }
            categories[category].push(name);
        });

        // Create pivot table
        const pivotContainer = document.createElement('div');
        pivotContainer.className = 'pivot-table';
        pivotContainer.style.cssText = 'display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1.5rem;';

        Object.keys(categories).forEach(category => {
            const categoryCol = document.createElement('div');
            categoryCol.className = 'pivot-column';

            const categoryHeader = document.createElement('div');
            categoryHeader.className = 'pivot-header';
            categoryHeader.style.cssText = 'font-weight: 600; color: #0d2240; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 1px; padding-bottom: 0.75rem; border-bottom: 2px solid #0d2240; margin-bottom: 0.75rem;';
            categoryHeader.textContent = category;
            categoryCol.appendChild(categoryHeader);

            categories[category].forEach((skill, skillIndex) => {
                const skillItem = document.createElement('div');
                skillItem.className = 'pivot-item';
                skillItem.style.cssText = 'padding: 0.4rem 0; color: #0d2240; font-size: 0.85rem; border-bottom: 1px solid #e9ecef;';
                skillItem.textContent = skill;
                categoryCol.appendChild(skillItem);
            });

            pivotContainer.appendChild(categoryCol);
        });

        container.appendChild(pivotContainer);
    }

    // Row count
    const count = document.createElement('div');
    count.className = 'row-count';
    count.textContent = `${values.length} record${values.length !== 1 ? 's' : ''}`;
    container.appendChild(count);

    return container;
}

function getGithubUsername() {
    const githubLink = PORTFOLIO_DATA.social_links.find(link => link.platform === 'GitHub');
    if (!githubLink) return 'acwints';
    if (githubLink.username) {
        return githubLink.username.replace(/^@/, '');
    }
    try {
        const url = new URL(githubLink.url);
        return url.pathname.replace(/\//g, '') || 'acwints';
    } catch {
        return 'acwints';
    }
}

function formatBytes(bytes) {
    if (bytes >= 1e6) return (bytes / 1e6).toFixed(1) + 'M';
    if (bytes >= 1e3) return (bytes / 1e3).toFixed(1) + 'K';
    return String(bytes);
}

function buildLanguagesHtml(languages) {
    if (!languages || Object.keys(languages).length === 0) return '';
    const total = Object.values(languages).reduce((a, b) => a + b, 0);
    const entries = Object.entries(languages)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12);
    const rows = entries.map(([lang, bytes]) => {
        const pct = total > 0 ? (100 * bytes / total).toFixed(1) : 0;
        return `
            <div class="code-lang-row">
                <span class="code-lang-name">${lang}</span>
                <span class="code-lang-bar-wrap">
                    <span class="code-lang-bar" style="width: ${pct}%"></span>
                </span>
                <span class="code-lang-value">${formatBytes(bytes)}</span>
            </div>
        `;
    }).join('');
    return `
        <div class="code-languages">
            <div class="code-lang-title">Languages used</div>
            <div class="code-lang-list">${rows}</div>
        </div>
    `;
}

async function renderCodeSection() {
    const username = getGithubUsername();
    const githubUrl = `https://github.com/${username}`;
    // GitHub's /contributions URL returns HTML, not an image. Use ghchart.rshah.org for embeddable SVG.
    const contributionGraphUrl = `https://ghchart.rshah.org/${username}`;

    const container = document.createElement('div');
    container.className = 'results-table code-section';
    container.innerHTML = `
        <h1 class="results-table-title">Code</h1>
        <div class="code-header">
            <div class="code-header-copy">GitHub contribution activity</div>
            <a href="${githubUrl}" target="_blank" rel="noopener" class="code-github-link">View GitHub</a>
        </div>
        <div class="code-graph-wrap">
            <img src="${contributionGraphUrl}" alt="${username} GitHub contribution graph" class="code-graph-img">
        </div>
        <div class="code-languages-wrap" id="code-languages-wrap">
            <div class="loading">Loading languages...</div>
        </div>
    `;
    resultsContent.appendChild(container);

    const wrap = document.getElementById('code-languages-wrap');
    try {
        const res = await fetch('github-stats.json');
        if (!res.ok) throw new Error(res.status);
        const data = await res.json();
        const html = buildLanguagesHtml(data.languages);
        wrap.innerHTML = html || '<div class="code-muted">No language data yet.</div>';
    } catch {
        wrap.innerHTML = '<div class="code-muted">Language data unavailable.</div>';
    }
}

// Update chart based on query type
function updateChart(chartType) {
    // Destroy existing chart
    if (currentChart) {
        currentChart.destroy();
        currentChart = null;
    }

    chartArea.classList.remove('is-hidden');

    // Hide custom containers if they exist
    const logosContainer = document.getElementById('education-logos');
    if (logosContainer) {
        logosContainer.style.display = 'none';
    }
    if (!chartType) {
        chartCanvas.style.display = 'none';
        chartArea.classList.add('is-hidden');
        return;
    }

    chartCanvas.style.display = 'block';
    const ctx = chartCanvas.getContext('2d');

    const chartOptions = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { display: false }
        },
        scales: {
            x: {
                grid: { color: '#e9ecef' },
                ticks: {
                    color: '#6c757d',
                    font: { family: "'JetBrains Mono', monospace", size: 10 }
                }
            },
            y: {
                grid: { color: '#e9ecef' },
                ticks: {
                    color: '#6c757d',
                    font: { family: "'JetBrains Mono', monospace", size: 10 }
                },
                beginAtZero: true
            }
        }
    };

    if (chartType === 'skills') {
        const skillsData = PORTFOLIO_DATA.skills;
        currentChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: skillsData.map(s => s.name),
                datasets: [{
                    data: skillsData.map(s => s.proficiency),
                    backgroundColor: '#0d2240',
                    borderRadius: 4
                }]
            },
            options: {
                ...chartOptions,
                scales: {
                    ...chartOptions.scales,
                    y: { ...chartOptions.scales.y, max: 5 }
                }
            }
        });
    } else if (chartType === 'experience') {
        // Company colors
        const companyColors = {
            'S&P Global': '#cc0000',
            'ClassPass': '#00b4d8',
            'Winter Advisory': '#4a90a4',
            'Immeasurable': '#7b2cbf',
            'Kahani': '#e85d04',
            'Bantee': '#2d6a4f',
            'True Classic': '#0d2240'
        };

        // Build timeline data
        const minYear = 2015;
        const maxYear = new Date().getFullYear() + 1;

        // Parse experience data with decimal dates, combining same company entries
        const experiencesByCompany = {};
        PORTFOLIO_DATA.experience.forEach(e => {
            const start = new Date(e.start_date);
            const end = e.end_date === 'Present' ? new Date() : new Date(e.end_date);
            const startDecimal = start.getUTCFullYear() + (start.getUTCMonth() / 12);
            const endDecimal = end.getUTCFullYear() + (end.getUTCMonth() / 12);

            if (experiencesByCompany[e.company]) {
                // Extend existing entry to cover full range
                experiencesByCompany[e.company].startDecimal = Math.min(experiencesByCompany[e.company].startDecimal, startDecimal);
                experiencesByCompany[e.company].endDecimal = Math.max(experiencesByCompany[e.company].endDecimal, endDecimal);
            } else {
                experiencesByCompany[e.company] = {
                    company: e.company,
                    startDecimal,
                    endDecimal
                };
            }
        });
        const experiences = Object.values(experiencesByCompany).sort((a, b) => a.startDecimal - b.startDecimal);

        // Check for overlaps and assign rows only when needed
        const rows = [[]];
        experiences.forEach(exp => {
            let assignedRow = -1;
            // Try to fit in existing rows
            for (let i = 0; i < rows.length; i++) {
                const hasOverlap = rows[i].some(existing =>
                    !(exp.startDecimal >= existing.endDecimal || exp.endDecimal <= existing.startDecimal)
                );
                if (!hasOverlap) {
                    assignedRow = i;
                    break;
                }
            }
            // Need a new row if overlaps with all existing rows
            if (assignedRow === -1) {
                assignedRow = rows.length;
                rows.push([]);
            }
            exp.row = assignedRow;
            rows[assignedRow].push(exp);
        });

        // Create row labels
        const rowLabels = rows.map((_, i) => '');

        // Create datasets for each company
        const datasets = experiences.map(exp => {
            // Create data array with null for other rows
            const data = rowLabels.map((_, i) =>
                i === exp.row ? [exp.startDecimal, exp.endDecimal] : null
            );

            return {
                label: exp.company,
                data: data,
                backgroundColor: companyColors[exp.company] || '#6c757d',
                borderRadius: 4,
                barThickness: rows.length > 1 ? 16 : 24,
                skipNull: true
            };
        });

        currentChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: rowLabels,
                datasets: datasets
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                indexAxis: 'y',
                animation: false,
                plugins: {
                    legend: {
                        display: true,
                        position: 'bottom',
                        labels: {
                            color: '#6c757d',
                            font: { family: "'JetBrains Mono', monospace", size: 9 },
                            boxWidth: 12,
                            padding: 8,
                            sort: (a, b) => {
                                // Already sorted by start date in datasets array
                                return a.datasetIndex - b.datasetIndex;
                            }
                        }
                    },
                    tooltip: {
                        callbacks: {
                            label: function(context) {
                                const data = context.raw;
                                if (!data) return '';
                                const startYear = Math.floor(data[0]);
                                const startMonth = Math.round((data[0] - startYear) * 12) + 1;
                                const endYear = Math.floor(data[1]);
                                const endMonth = Math.round((data[1] - endYear) * 12) + 1;
                                return `${context.dataset.label}: ${startMonth}/${startYear} - ${endMonth}/${endYear}`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        type: 'linear',
                        min: minYear,
                        max: maxYear,
                        grid: { color: '#e9ecef' },
                        ticks: {
                            color: '#6c757d',
                            font: { family: "'JetBrains Mono', monospace", size: 10 },
                            stepSize: 1,
                            callback: function(value) {
                                return value.toString();
                            }
                        }
                    },
                    y: {
                        stacked: true,
                        display: false
                    }
                },
                barPercentage: 0.9,
                categoryPercentage: 0.9
            }
        });
    } else if (chartType === 'education') {
        // Display education logos instead of a chart
        chartCanvas.style.display = 'none';
        const chartArea = document.getElementById('chart-area');

        // Create logos container
        let logosContainer = document.getElementById('education-logos');
        if (!logosContainer) {
            logosContainer = document.createElement('div');
            logosContainer.id = 'education-logos';
            logosContainer.className = 'education-logos';
            chartArea.appendChild(logosContainer);
        }
        logosContainer.style.display = 'flex';
        logosContainer.innerHTML = '';

        PORTFOLIO_DATA.education.forEach(edu => {
            const logoWrapper = document.createElement('div');
            logoWrapper.className = 'education-logo';

            const img = document.createElement('img');
            img.src = edu.logo;
            img.alt = edu.school;
            img.className = 'education-logo-image';

            const label = document.createElement('span');
            label.textContent = edu.year;
            label.className = 'education-logo-year';

            logoWrapper.appendChild(img);
            logoWrapper.appendChild(label);
            logosContainer.appendChild(logoWrapper);
        });
    }
}

// Arrow shortcuts apply only while a query has focus.
queryList.addEventListener('keydown', event => {
    const directions = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };
    if (!(event.key in directions)) return;
    const links = [...queryList.children];
    const index = links.indexOf(event.target);
    if (index < 0) return;
    event.preventDefault();
    links[Math.max(0, Math.min(links.length - 1, index + directions[event.key]))].focus();
});

window.addEventListener('hashchange', () => void renderSelection(true));
renderQueryList();
renderFeaturedProjects();
void renderSelection();
