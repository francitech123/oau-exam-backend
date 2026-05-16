<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Modernize · Admin Dashboard Clone</title>
    <link href="https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,300;14..32,400;14..32,500;14..32,600;14..32,700;14..32,800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/css/all.min.css">
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }

        body {
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
            background: #f5f7fb;
            color: #1e293b;
            overflow-x: hidden;
        }

        .app {
            display: flex;
            min-height: 100vh;
        }

        /* ========== SIDEBAR - FULL NAVIGATION ========== */
        .sidebar {
            width: 280px;
            background: #ffffff;
            border-right: 1px solid #e4e9f0;
            position: fixed;
            left: 0;
            top: 0;
            bottom: 0;
            overflow-y: auto;
            z-index: 100;
        }

        .sidebar-header {
            padding: 24px 24px;
            border-bottom: 1px solid #eef2f8;
            margin-bottom: 16px;
        }

        .logo {
            display: flex;
            align-items: center;
            gap: 8px;
            font-size: 1.4rem;
            font-weight: 800;
            color: #0f172a;
        }

        .logo i {
            font-size: 1.5rem;
            color: #3b82f6;
        }

        .nav-menu {
            list-style: none;
            padding: 0 16px;
        }

        .nav-item {
            margin-bottom: 2px;
        }

        .nav-link {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 10px 16px;
            color: #5b6e8c;
            text-decoration: none;
            border-radius: 10px;
            font-weight: 500;
            font-size: 0.9rem;
            transition: all 0.2s;
        }

        .nav-link i {
            width: 20px;
            font-size: 1rem;
        }

        .nav-link:hover {
            background: #f0f4f9;
            color: #1e293b;
        }

        .nav-link.active {
            background: #3b82f6;
            color: white;
        }

        .nav-divider {
            height: 1px;
            background: #eef2f8;
            margin: 16px 16px;
        }

        .nav-label {
            font-size: 0.7rem;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.8px;
            color: #94a3b8;
            padding: 12px 16px 6px 16px;
        }

        /* ========== MAIN CONTENT ========== */
        .main-content {
            flex: 1;
            margin-left: 280px;
            padding: 24px 32px;
        }

        /* Top Bar */
        .top-bar {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 28px;
            background: white;
            padding: 12px 24px;
            border-radius: 16px;
            border: 1px solid #eef2f8;
        }

        .page-title h1 {
            font-size: 1.5rem;
            font-weight: 700;
        }

        .header-actions {
            display: flex;
            gap: 16px;
            align-items: center;
        }

        .search-box {
            background: #f8fafc;
            padding: 8px 16px;
            border-radius: 40px;
            display: flex;
            align-items: center;
            gap: 8px;
            border: 1px solid #eef2f8;
        }

        .search-box input {
            border: none;
            background: transparent;
            outline: none;
        }

        .avatar {
            width: 40px;
            height: 40px;
            background: #3b82f6;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            color: white;
            cursor: pointer;
        }

        /* Dashboard Grid */
        .dashboard-grid {
            display: grid;
            grid-template-columns: 2fr 1fr;
            gap: 24px;
            margin-bottom: 24px;
        }

        /* Sales Overview Card */
        .sales-card {
            background: white;
            border-radius: 20px;
            padding: 1.5rem;
            border: 1px solid #eef2f8;
        }

        .card-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 20px;
        }

        .card-header h3 {
            font-size: 1.1rem;
            font-weight: 600;
        }

        .dropdown-select {
            background: #f8fafc;
            padding: 6px 12px;
            border-radius: 8px;
            font-size: 0.8rem;
            border: 1px solid #eef2f8;
            cursor: pointer;
        }

        .chart-container {
            margin: 20px 0;
        }

        .bar-chart {
            display: flex;
            align-items: flex-end;
            gap: 12px;
            height: 200px;
            margin-top: 20px;
        }

        .bar {
            flex: 1;
            background: #3b82f6;
            border-radius: 8px 8px 0 0;
        }

        .bar:nth-child(1) { height: 140px; }
        .bar:nth-child(2) { height: 180px; }
        .bar:nth-child(3) { height: 120px; }
        .bar:nth-child(4) { height: 200px; }
        .bar:nth-child(5) { height: 160px; }
        .bar:nth-child(6) { height: 220px; }
        .bar:nth-child(7) { height: 130px; }
        .bar:nth-child(8) { height: 190px; }

        .x-axis {
            display: flex;
            justify-content: space-around;
            margin-top: 12px;
            font-size: 0.7rem;
            color: #64748b;
        }

        .line-indicator {
            margin-top: 16px;
            color: #ef4444;
            font-size: 0.8rem;
            display: flex;
            align-items: center;
            gap: 8px;
        }

        .legend {
            display: flex;
            gap: 20px;
            margin-top: 16px;
            font-size: 0.8rem;
        }

        .legend-color {
            width: 12px;
            height: 12px;
            border-radius: 2px;
            display: inline-block;
            margin-right: 6px;
        }

        /* Right Column */
        .right-column {
            display: flex;
            flex-direction: column;
            gap: 24px;
        }

        .yearly-card, .monthly-card, .transactions-card, .performers-card, .budget-card {
            background: white;
            border-radius: 20px;
            padding: 1.5rem;
            border: 1px solid #eef2f8;
        }

        .yearly-header, .budget-header {
            display: flex;
            justify-content: space-between;
            margin-bottom: 16px;
        }

        .yearly-amount, .monthly-amount {
            font-size: 2rem;
            font-weight: 800;
            margin: 8px 0;
        }

        .trend-badge {
            background: #e6f7ec;
            color: #10b981;
            padding: 2px 8px;
            border-radius: 20px;
            font-size: 0.7rem;
        }

        .mini-bar {
            background: #eef2ff;
            height: 60px;
            border-radius: 8px;
            margin: 16px 0;
        }

        .mini-bar-fill {
            background: #3b82f6;
            width: 75%;
            height: 100%;
            border-radius: 8px;
        }

        .transaction-item {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 12px 0;
            border-bottom: 1px solid #f0f2f8;
        }

        .transaction-time {
            font-weight: 600;
            font-size: 0.9rem;
        }

        .transaction-desc {
            color: #475569;
            font-size: 0.8rem;
        }

        .transaction-amount {
            font-weight: 700;
        }

        .performer-item {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 12px 0;
            border-bottom: 1px solid #f0f2f8;
        }

        .performer-avatar {
            width: 40px;
            height: 40px;
            background: #eef2ff;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 700;
        }

        .budget-progress {
            background: #eef2f8;
            height: 8px;
            border-radius: 10px;
            margin: 16px 0;
        }

        .budget-progress-fill {
            background: #3b82f6;
            width: 68%;
            height: 100%;
            border-radius: 10px;
        }

        .bottom-row {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 24px;
            margin-top: 8px;
        }

        @media (max-width: 1100px) {
            .dashboard-grid, .bottom-row {
                grid-template-columns: 1fr;
            }
            .main-content {
                margin-left: 280px;
                padding: 20px;
            }
        }

        @media (max-width: 768px) {
            .sidebar {
                transform: translateX(-100%);
                position: fixed;
            }
            .main-content {
                margin-left: 0;
            }
        }
    </style>
</head>
<body>
<div class="app">
    <!-- ========== SIDEBAR - COMPLETE NAVIGATION (ALL ITEMS VISIBLE) ========== -->
    <aside class="sidebar">
        <div class="sidebar-header">
            <div class="logo">
                <i class="fas fa-chart-line"></i>
                <span>Modernize</span>
            </div>
        </div>

        <!-- HOME section -->
        <div class="nav-label">HOME</div>
        <ul class="nav-menu">
            <li class="nav-item"><a href="#" class="nav-link active"><i class="fas fa-tachometer-alt"></i> Dashboard</a></li>
            <li class="nav-item"><a href="#" class="nav-link"><i class="fas fa-chart-line"></i> Analytical</a></li>
            <li class="nav-item"><a href="#" class="nav-link"><i class="fas fa-shopping-cart"></i> eCommerce</a></li>
            <li class="nav-item"><a href="#" class="nav-link"><i class="fas fa-globe"></i> Front Pages</a></li>
        </ul>

        <div class="nav-divider"></div>

        <!-- UI section -->
        <div class="nav-label">UI</div>
        <ul class="nav-menu">
            <li class="nav-item"><a href="#" class="nav-link"><i class="fas fa-square"></i> Buttons</a></li>
            <li class="nav-item"><a href="#" class="nav-link"><i class="fas fa-exclamation-triangle"></i> Alerts</a></li>
            <li class="nav-item"><a href="#" class="nav-link"><i class="fas fa-credit-card"></i> Card</a></li>
            <li class="nav-item"><a href="#" class="nav-link"><i class="fas fa-font"></i> Typography</a></li>
        </ul>

        <div class="nav-divider"></div>

        <!-- UI Elements section -->
        <div class="nav-label">UI Elements</div>
        <ul class="nav-menu">
            <li class="nav-item"><a href="#" class="nav-link"><i class="fas fa-cubes"></i> Components</a></li>
            <li class="nav-item"><a href="#" class="nav-link"><i class="fas fa-layer-group"></i> Cards</a></li>
            <li class="nav-item"><a href="#" class="nav-link"><i class="fas fa-table"></i> Forms</a></li>
        </ul>
    </aside>

    <!-- ========== MAIN CONTENT ========== -->
    <main class="main-content">
        <!-- Top Bar -->
        <div class="top-bar">
            <div class="page-title">
                <h1>Dashboard</h1>
            </div>
            <div class="header-actions">
                <div class="search-box">
                    <i class="fas fa-search"></i>
                    <input type="text" placeholder="Search...">
                </div>
                <div class="avatar">
                    <i class="fas fa-user"></i>
                </div>
            </div>
        </div>

        <!-- Main Grid: Sales Overview + Right Column -->
        <div class="dashboard-grid">
            <!-- Sales Overview Card -->
            <div class="sales-card">
                <div class="card-header">
                    <h3>Sales Overview</h3>
                    <select class="dropdown-select">
                        <option>March 2025 ▼</option>
                        <option>February 2025</option>
                        <option>January 2025</option>
                    </select>
                </div>
                <div class="chart-container">
                    <div class="bar-chart">
                        <div class="bar"></div>
                        <div class="bar"></div>
                        <div class="bar"></div>
                        <div class="bar"></div>
                        <div class="bar"></div>
                        <div class="bar"></div>
                        <div class="bar"></div>
                        <div class="bar"></div>
                    </div>
                    <div class="x-axis">
                        <span>16/08</span><span>17/08</span><span>18/08</span><span>19/08</span>
                        <span>20/08</span><span>21/08</span><span>22/08</span><span>23/08</span>
                    </div>
                    <div class="line-indicator">
                        <i class="fas fa-chart-line" style="color:#ef4444;"></i>
                        <span><strong>+9%</strong> last year</span>
                    </div>
                    <div class="legend">
                        <div><span class="legend-color" style="background:#3b82f6;"></span> Blue bars: $36,358</div>
                        <div><span class="legend-color" style="background:#ef4444;"></span> Red line: +9% last year</div>
                    </div>
                </div>
            </div>

            <!-- Right Column -->
            <div class="right-column">
                <!-- Yearly Breakup -->
                <div class="yearly-card">
                    <div class="yearly-header">
                        <h3>Yearly Breakup</h3>
                        <i class="fas fa-ellipsis-h"></i>
                    </div>
                    <div class="yearly-amount">$36,358</div>
                    <div><span class="trend-badge"><i class="fas fa-arrow-up"></i> +9%</span> last year</div>
                    <div class="mini-bar">
                        <div class="mini-bar-fill"></div>
                    </div>
                    <select class="dropdown-select" style="margin-top: 12px;">
                        <option>March 2025 ▼</option>
                        <option>February 2025</option>
                    </select>
                </div>

                <!-- Monthly Earnings -->
                <div class="monthly-card">
                    <h3>Monthly Earnings</h3>
                    <div class="monthly-amount">$6,820</div>
                    <div><span class="trend-badge"><i class="fas fa-arrow-up"></i> +9%</span> last year</div>
                </div>
            </div>
        </div>

        <!-- Bottom Row: Recent Transactions + Top Performers + Budget -->
        <div class="bottom-row">
            <!-- Recent Transactions -->
            <div class="transactions-card">
                <h3>Recent Transactions</h3>
                <div class="transaction-item">
                    <div>
                        <div class="transaction-time">09:30</div>
                        <div class="transaction-desc">Payment received from John Doe of $365.90</div>
                    </div>
                    <div class="transaction-amount">$365.90</div>
                </div>
                <div class="transaction-item">
                    <div>
                        <div class="transaction-time">11:45</div>
                        <div class="transaction-desc">Payment received from Jane Smith of $1,240.00</div>
                    </div>
                    <div class="transaction-amount">$1,240.00</div>
                </div>
                <div class="transaction-item">
                    <div>
                        <div class="transaction-time">14:20</div>
                        <div class="transaction-desc">Payment received from Mike Johnson of $589.30</div>
                    </div>
                    <div class="transaction-amount">$589.30</div>
                </div>
                <div class="transaction-item">
                    <div>
                        <div class="transaction-time">16:50</div>
                        <div class="transaction-desc">Payment received from Sarah Williams of $892.45</div>
                    </div>
                    <div class="transaction-amount">$892.45</div>
                </div>
            </div>

            <div>
                <!-- Top Performers -->
                <div class="performers-card" style="margin-bottom: 24px;">
                    <h3>Top Performers</h3>
                    <div class="performer-item">
                        <div class="performer-avatar"><i class="fas fa-user"></i></div>
                        <div><strong>Best Employees</strong><br><span style="font-size:0.75rem; color:#64748b;">John Doe · $12,450</span></div>
                        <div style="margin-left: auto; color:#10b981;">+23%</div>
                    </div>
                    <div class="performer-item">
                        <div class="performer-avatar"><i class="fas fa-user"></i></div>
                        <div><strong>Best Employees</strong><br><span style="font-size:0.75rem; color:#64748b;">Jane Smith · $10,890</span></div>
                        <div style="margin-left: auto; color:#10b981;">+18%</div>
                    </div>
                    <div class="performer-item">
                        <div class="performer-avatar"><i class="fas fa-user"></i></div>
                        <div><strong>Best Employees</strong><br><span style="font-size:0.75rem; color:#64748b;">Mike Johnson · $8,230</span></div>
                        <div style="margin-left: auto; color:#10b981;">+12%</div>
                    </div>
                </div>

                <!-- Budget -->
                <div class="budget-card">
                    <div class="budget-header">
                        <h3>Budget</h3>
                        <select class="dropdown-select">
                            <option>March 2025 ▼</option>
                        </select>
                    </div>
                    <div class="budget-progress">
                        <div class="budget-progress-fill"></div>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-top: 12px;">
                        <span>Spent: $24,500</span>
                        <span>Remaining: $11,500</span>
                    </div>
                </div>
            </div>
        </div>
    </main>
</div>
</body>
</html>
