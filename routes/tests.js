<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=yes, viewport-fit=cover">
    <title>Test Mode • OAU Exam CBT Practice</title>
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/css/all.min.css">
    
    <!-- MathJax Configuration -->
    <script>
        MathJax = {
            tex: {
                inlineMath: [['$', '$'], ['\\(', '\\)']],
                displayMath: [['$$', '$$'], ['\\[', '\\]']],
                processEscapes: true
            },
            options: {
                ignoreHtmlClass: 'no-mathjax',
                processHtmlClass: 'mathjax-process'
            }
        };
    </script>
    <script id="MathJax-script" async src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-mml-chtml.js"></script>
    
    <style>
        *{margin:0;padding:0;box-sizing:border-box;font-family:'Segoe UI','Inter',sans-serif}
        
        /* Light Mode Variables */
        :root{--primary:#7c3aed;--primary-light:#a78bfa;--success:#10b981;--warning:#f59e0b;--danger:#ef4444;--bg:#0f172a;--card:#1e293b;--border:#334155;--text:#f1f5f9;--text2:#94a3b8;--card-hover:#2d3a5e}
        
        body.light-mode{--bg:#f8fafc;--card:#ffffff;--border:#e2e8f0;--text:#0f172a;--text2:#475569;--card-hover:#f1f5f9}
        
        body{background:var(--bg);color:var(--text);width:100%;overflow-x:hidden;overflow-y:auto;min-height:100vh}
        
        @keyframes fadeIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:.6}}
        @keyframes gradientShift{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}
        @keyframes clickRipple{0%{transform:scale(1)}50%{transform:scale(.95)}100%{transform:scale(1)}}
        
        .theme-toggle{background:rgba(167,139,250,0.15);border:1px solid var(--border);color:var(--text);width:38px;height:38px;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all .2s}
        .theme-toggle:hover{background:var(--primary-light);color:#fff}
        
        .premium-badge-fixed{position:fixed;top:15px;left:15px;z-index:1000;background:linear-gradient(135deg,#f59e0b,#ef4444);color:#fff;width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:1.2rem;box-shadow:0 2px 10px rgba(0,0,0,.2);cursor:pointer;transition:all .2s}
        .premium-badge-fixed:hover{transform:scale(1.05)}
        
        .free-badge-fixed{position:fixed;top:15px;left:15px;z-index:1000;background:rgba(167,139,250,0.2);border:1px solid var(--primary-light);color:var(--primary-light);width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:1rem;box-shadow:0 2px 10px rgba(0,0,0,.1);cursor:pointer}
        
        .header{background:rgba(15,23,42,.98);backdrop-filter:blur(10px);padding:14px 20px;display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;z-index:100;border-bottom:1px solid var(--border);margin-left:50px}
        body.light-mode .header{background:rgba(255,255,255,.98)}
        .header .logo{display:flex;align-items:center;gap:8px;font-weight:700;font-size:1.1rem;color:var(--text);text-decoration:none}
        .header-actions{display:flex;align-items:center;gap:12px}
        .back-link{color:var(--text2);text-decoration:none;display:flex;align-items:center;gap:6px;font-size:.9rem;background:none;border:none;cursor:pointer}
        .back-link:hover{color:var(--text)}
        
        .container{max-width:95%;margin:0 auto;padding:20px 16px 120px 16px;width:100%}
        @media(min-width:768px){.container{max-width:90%}}
        @media(min-width:1024px){.container{max-width:85%}}
        @media(min-width:1440px){.container{max-width:80%}}
        
        .screen{animation:fadeIn .4s ease}.screen.hidden{display:none!important}
        .page-title{text-align:center;margin-bottom:24px}
        .page-title h1{font-size:clamp(1.2rem,4vw,1.8rem);display:flex;align-items:center;justify-content:center;gap:10px}
        .page-title h1 i{color:var(--primary-light)}
        
        .faculty-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:clamp(8px,2vw,14px)}
        @media(min-width:500px){.faculty-grid{grid-template-columns:repeat(3,1fr)}}
        @media(min-width:768px){.faculty-grid{grid-template-columns:repeat(4,1fr)}}
        @media(min-width:1200px){.faculty-grid{grid-template-columns:repeat(5,1fr)}}
        .faculty-grid.collapsed .faculty-card:nth-child(n+5){display:none}
        
        .faculty-card{background:var(--card);border:2px solid var(--border);border-radius:clamp(12px,2vw,18px);padding:clamp(14px,3vw,24px) clamp(8px,2vw,14px);text-align:center;cursor:pointer;transition:all .25s;width:100%}
        .faculty-card:hover{border-color:var(--primary-light);transform:translateY(-4px);box-shadow:0 12px 30px rgba(0,0,0,.3);background:var(--card-hover)}
        .faculty-card i{font-size:clamp(1.3rem,3vw,2rem);color:var(--primary-light);margin-bottom:8px;display:block}
        .faculty-card h3{font-size:clamp(.7rem,1.5vw,.9rem);font-weight:600;color:var(--text)}
        .faculty-card .count{font-size:clamp(.6rem,1.2vw,.72rem);color:var(--text2)}
        
        .see-more-link{text-align:center;margin-top:16px;margin-bottom:8px}
        .see-more-link button{background:none;border:none;color:var(--primary-light);font-size:.8rem;cursor:pointer;text-decoration:underline;padding:6px 12px;font-weight:500;transition:all .2s}
        .see-more-link button:hover{color:var(--primary);opacity:.8}
        
        .level-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:clamp(8px,2vw,12px);margin-bottom:20px}
        .level-card{background:var(--card);border:2px solid var(--border);border-radius:14px;padding:clamp(14px,2.5vw,20px) clamp(8px,1.5vw,12px);text-align:center;cursor:pointer;transition:all .2s}
        .level-card:hover:not(.locked){border-color:var(--primary-light);background:var(--card-hover)}.level-card.locked{opacity:.4;cursor:not-allowed}
        .level-card i{color:var(--primary-light);font-size:clamp(1rem,2vw,1.4rem);margin-bottom:5px}.level-card h4{font-size:clamp(.75rem,1.5vw,.9rem);color:var(--text)}
        .badge{font-size:clamp(.55rem,1vw,.65rem);padding:3px 10px;border-radius:20px;display:inline-block;margin-top:6px;font-weight:600}
        .badge-ok{background:var(--success);color:#fff}.badge-wait{background:var(--warning);color:#000}
        
        .semester-label{color:var(--text2);font-size:clamp(.7rem,1.3vw,.8rem);text-transform:uppercase;letter-spacing:1px;margin:clamp(12px,2vw,20px) 0 10px;font-weight:700}
        .courses-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:clamp(8px,2vw,12px);margin-bottom:16px}
        @media(min-width:500px){.courses-grid{grid-template-columns:repeat(3,1fr)}}
        @media(min-width:768px){.courses-grid{grid-template-columns:repeat(4,1fr)}}
        @media(min-width:1200px){.courses-grid{grid-template-columns:repeat(5,1fr)}}
        
        .course-card{position:relative;border-radius:clamp(12px,2vw,18px);padding:clamp(16px,3vw,26px) clamp(8px,2vw,14px);text-align:center;cursor:pointer;transition:all .3s;display:flex;flex-direction:column;align-items:center;gap:clamp(6px,1vw,10px);background-size:200% 200%;animation:gradientShift 4s ease infinite;border:1px solid rgba(255,255,255,.15);overflow:hidden;min-height:clamp(100px,18vw,140px);justify-content:center;width:100%}
        .course-card::before{content:'';position:absolute;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.25);z-index:0;border-radius:inherit}
        .course-card:hover{transform:translateY(-5px);box-shadow:0 15px 35px rgba(0,0,0,.4)}
        .course-card i{font-size:clamp(1.2rem,2.5vw,1.8rem);z-index:1;position:relative;text-shadow:0 2px 10px rgba(0,0,0,.3)}
        .course-card .code{z-index:1;position:relative;font-weight:700;font-size:clamp(.8rem,1.6vw,1.1rem);text-shadow:0 1px 5px rgba(0,0,0,.3);color:#fff}
        .course-card .name{z-index:1;position:relative;font-size:clamp(.6rem,1.1vw,.75rem);opacity:.9;line-height:1.3;text-shadow:0 1px 3px rgba(0,0,0,.3);color:#fff}
        .course-card.locked{opacity:0.6}
        .free-badge{position:absolute;top:8px;right:8px;background:#10b981;color:#fff;font-size:.55rem;padding:2px 8px;border-radius:20px;z-index:2;font-weight:600}
        .premium-badge{position:absolute;top:8px;right:8px;background:#f59e0b;color:#000;font-size:.55rem;padding:2px 8px;border-radius:20px;z-index:2;font-weight:600}
        
        .back-btn2{background:var(--border);color:var(--text);border:none;padding:9px 16px;border-radius:30px;cursor:pointer;font-size:.82rem;display:inline-flex;align-items:center;gap:5px;margin-bottom:15px}
        
        .entry-card{background:var(--card);border-radius:clamp(20px,3vw,28px);padding:clamp(24px,4vw,40px) clamp(16px,3vw,28px);text-align:center;margin:20px 0;border:2px solid var(--primary);width:100%}
        .entry-card .icon{font-size:clamp(2.5rem,5vw,4rem);margin-bottom:12px}.entry-card h1{color:var(--text);font-size:clamp(1.2rem,2.5vw,1.6rem)}
        .stat-row{display:flex;justify-content:center;gap:12px;margin:20px 0;flex-wrap:wrap}
        .stat-badge{background:rgba(167,139,250,.15);border:1px solid rgba(167,139,250,.3);padding:8px 16px;border-radius:30px;color:var(--primary-light);font-size:clamp(.75rem,1.3vw,.88rem);display:flex;align-items:center;gap:5px}
        .hint-notice{color:var(--warning);font-size:.82rem;margin:10px 0;display:flex;align-items:center;justify-content:center;gap:6px}
        
        .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:clamp(10px,2vw,16px) clamp(18px,3vw,28px);border:none;border-radius:14px;font-weight:700;font-size:clamp(.8rem,1.4vw,1rem);cursor:pointer;transition:all .2s;text-align:center;color:#fff;position:relative;overflow:hidden}
        .btn:active{animation:clickRipple .3s ease}
        .btn:disabled{opacity:.6;cursor:not-allowed;animation:none}
        .btn-start{width:100%;background:linear-gradient(135deg,var(--primary),var(--primary-light));font-size:clamp(1rem,2vw,1.3rem);padding:clamp(14px,2.5vw,20px)}
        .btn-start:hover:not(:disabled){transform:translateY(-2px);box-shadow:0 10px 25px rgba(124,58,237,.3)}
        .btn-secondary{background:var(--border);flex:1}
        .btn-primary{background:var(--primary);flex:1}
        .btn-success{background:var(--success);width:100%;margin-top:12px}
        .btn-danger{background:var(--border);color:var(--text);padding:8px 14px;border-radius:30px;font-size:.75rem}
        .btn-hint{background:var(--warning);color:#000;width:100%;margin-bottom:12px;font-weight:600}
        
        .test-header{background:var(--card);border-radius:20px;padding:clamp(14px,2vw,22px);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:20px;border:1px solid var(--border)}
        .timer-box{background:var(--primary);color:#fff;padding:10px 18px;border-radius:40px;font-size:clamp(1.2rem,2.5vw,1.6rem);font-weight:700;font-family:'Courier New',monospace;min-width:80px;text-align:center}
        .timer-box.warning{background:var(--warning);color:#000;animation:pulse 1s infinite}
        .timer-box.danger{background:var(--danger);animation:pulse .5s infinite}
        .calc-btn-sm{background:var(--warning);color:#000;border:none;width:38px;height:38px;border-radius:50%;cursor:pointer;font-size:1rem;display:flex;align-items:center;justify-content:center;transition:all .2s}
        .calc-btn-sm:hover{transform:scale(1.1)}
        
        .question-card{background:var(--card);border-radius:20px;padding:clamp(16px,3vw,24px) clamp(14px,2.5vw,20px);margin-bottom:20px;border:1px solid var(--border)}
        .q-counter{color:var(--text2);margin-bottom:12px;font-size:clamp(.75rem,1.3vw,.88rem)}
        .q-text{font-size:clamp(.95rem,1.8vw,1.15rem);line-height:1.7;margin-bottom:22px;color:var(--text)}
        .q-text p{margin-bottom:8px}
        .options-area{display:flex;flex-direction:column;gap:10px;margin-bottom:15px}
        .opt{background:var(--bg);border:2px solid var(--border);border-radius:50px;padding:clamp(12px,2vw,16px) clamp(14px,2.5vw,20px);cursor:pointer;transition:all .2s;display:flex;align-items:center;gap:12px;color:var(--text)}
        .opt:hover{border-color:var(--primary-light)}
        .opt.selected{background:var(--primary);color:#fff;border-color:var(--primary-light)}
        .opt:active{animation:clickRipple .2s ease}
        .opt-prefix{font-weight:700;width:24px;flex-shrink:0}
        
        .hint-box{background:rgba(245,158,11,.1);border:1px solid var(--warning);border-radius:14px;padding:14px;margin:12px 0;display:none}
        .hint-box.show{display:flex;align-items:flex-start;gap:10px}
        .hint-box i{color:var(--warning);font-size:1.1rem;flex-shrink:0}
        .hint-box p{color:var(--text);margin:0}
        
        .nav-buttons{display:flex;gap:10px}
        .q-grid{display:grid;grid-template-columns:repeat(8,1fr);gap:5px;background:var(--card);border-radius:14px;padding:14px;max-height:180px;overflow-y:auto;margin-top:15px}
        @media(min-width:500px){.q-grid{grid-template-columns:repeat(10,1fr)}}
        .grid-btn{aspect-ratio:1;background:var(--bg);border:1px solid var(--border);border-radius:8px;display:flex;align-items:center;justify-content:center;font-weight:600;cursor:pointer;font-size:clamp(.65rem,1.1vw,.78rem);color:var(--text);transition:all .15s}
        .grid-btn:hover{background:var(--primary-light);color:#fff}
        .grid-btn.answered{background:var(--success);color:#fff}
        .grid-btn.current{background:var(--primary);color:#fff;box-shadow:0 0 8px rgba(124,58,237,.5)}
        
        .calc-overlay{display:none;position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.7);z-index:300;justify-content:center;align-items:center;padding:20px}
        .calc-overlay.show{display:flex}
        .calc-box{background:#1e293b;border-radius:16px;padding:20px;width:min(320px,90vw);border:1px solid #334155}
        .calc-box input{width:100%;padding:15px;background:#0f172a;border:1px solid #334155;border-radius:10px;color:#fff;font-size:1.5rem;text-align:right;margin-bottom:10px}
        .calc-btns{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
        .calc-btn{padding:15px;background:#334155;border:none;border-radius:10px;color:#fff;font-size:1.1rem;cursor:pointer}
        .calc-btn:hover{background:#475569}
        .calc-btn.op{background:#f59e0b;color:#000}
        .calc-btn.eq{background:#10b981;color:#fff}
        .calc-btn.clr{background:#ef4444;color:#fff}
        
        .cheat-warning{display:none;position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.9);z-index:400;justify-content:center;align-items:center;padding:20px;flex-direction:column;text-align:center}
        .cheat-warning.show{display:flex}
        .cheat-warning .icon{font-size:4rem;color:var(--danger);margin-bottom:16px}
        .cheat-warning h2{color:#fff;margin-bottom:8px}
        .cheat-warning p{color:var(--text2);margin-bottom:20px}
        .cheat-warning button{background:var(--danger);color:#fff;padding:14px 28px;border:none;border-radius:10px;font-weight:700;cursor:pointer}
        
        .footer-links{display:flex;justify-content:center;gap:20px;padding:20px 0;flex-wrap:wrap;border-top:1px solid var(--border);margin-top:20px}
        .footer-links a{color:var(--text2);text-decoration:none;font-size:.78rem}
        .copyright{text-align:center;color:var(--text2);font-size:.7rem;padding-bottom:10px}
        
        .bottom-nav{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,.95);backdrop-filter:blur(12px);padding:8px 20px;border-radius:50px;display:flex;gap:8px;z-index:98;border:1px solid var(--border);box-shadow:0 4px 20px rgba(0,0,0,.3)}
        body.light-mode .bottom-nav{background:rgba(255,255,255,.95)}
        .nav-item{display:flex;flex-direction:column;align-items:center;padding:6px 12px;border-radius:30px;color:var(--text2);text-decoration:none;font-size:.65rem;transition:all .2s}
        .nav-item i{font-size:1.1rem;margin-bottom:2px}.nav-item.active{background:var(--primary);color:#fff}.nav-item:hover:not(.active){background:var(--card-hover);color:var(--text)}
        
        .loading-spin{text-align:center;padding:40px;color:var(--text2)}.loading-spin i{font-size:2rem;animation:spin 1s linear infinite}
        @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
        
        .upgrade-banner{background:linear-gradient(135deg,#f59e0b,#ef4444);border-radius:12px;padding:14px 16px;margin:12px 0;text-align:center;cursor:pointer;transition:transform .2s}
        .upgrade-banner:hover{transform:scale(1.02)}
        .upgrade-banner p{color:#fff;font-weight:600;font-size:.85rem}
        .info-banner{background:rgba(16,185,129,0.15);border:1px solid rgba(16,185,129,0.3);border-radius:12px;padding:10px 16px;margin:12px 0;text-align:center}
        .info-banner p{color:var(--success);font-size:.75rem}
        
        .hidden{display:none!important}
    </style>
</head>
<body>

<div id="premiumBadge" class="free-badge-fixed"><i class="fas fa-user"></i></div>

<header class="header" id="mainHeader">
    <a href="/app" class="logo"><span>🎓</span><span>OAU Exam CBT Practice</span></a>
    <div class="header-actions">
        <button class="theme-toggle" id="themeToggleBtn" onclick="toggleThemeMode()"><i class="fas fa-moon"></i></button>
        <button class="back-link" onclick="goToDashboard()"><i class="fas fa-arrow-left"></i> Dashboard</button>
    </div>
</header>

<div class="container">
    <div id="facultyScreen" class="screen">
        <div class="page-title"><h1><i class="fas fa-flask"></i> Select Faculty for Test</h1></div>
        <div id="facultyGrid" class="faculty-grid collapsed"><div class="loading-spin"><i class="fas fa-spinner"></i><p>Loading faculties...</p></div></div>
        <div class="see-more-link" id="seeMoreLink" style="display:none"><button onclick="toggleFacultyGrid()"><i class="fas fa-chevron-down"></i> See More</button></div>
    </div>
    <div id="levelScreen" class="screen hidden">
        <div class="page-title"><h1 id="levelTitle">Select Level</h1></div>
        <button class="back-btn2" onclick="goToScreen('facultyScreen')"><i class="fas fa-arrow-left"></i> Change Faculty</button>
        <div id="levelGrid" class="level-grid"><div class="loading-spin"><i class="fas fa-spinner"></i></div></div>
    </div>
    <div id="courseScreen" class="screen hidden">
        <div class="page-title"><h1 id="coursePageTitle">Available Tests</h1></div>
        <button class="back-btn2" onclick="goToScreen('levelScreen')"><i class="fas fa-arrow-left"></i> Change Level</button>
        <div id="coursesContainer"></div>
    </div>
    <div id="entryScreen" class="screen hidden">
        <div id="entryContent"></div>
        <button class="back-btn2" onclick="goToScreen('courseScreen')" style="margin-top:10px"><i class="fas fa-arrow-left"></i> Change Course</button>
    </div>
    <div id="testScreen" class="screen hidden">
        <div class="test-header">
            <div><h2 id="testCourseTitle" style="font-size:clamp(.9rem,1.8vw,1.2rem);color:var(--text)"></h2><p id="testMeta" style="font-size:clamp(.7rem,1.2vw,.8rem);color:var(--text2)"></p></div>
            <div class="timer-calc-group" style="display:flex;align-items:center;gap:10px">
                <div class="timer-box" id="timerDisplay">--:--</div>
                <button class="calc-btn-sm" onclick="toggleCalculator()" title="Calculator"><i class="fas fa-calculator"></i></button>
                <button class="btn btn-danger" onclick="quitTest()" style="padding:8px 14px;font-size:.75rem"><i class="fas fa-times"></i> Quit</button>
            </div>
        </div>
        <div class="question-card mathjax-process">
            <div class="q-counter" id="qCounter"></div>
            <div class="q-text" id="qText"></div>
            <div class="options-area" id="optionsArea"></div>
            <div class="hint-box" id="hintBox"><i class="fas fa-lightbulb"></i><p id="hintText"></p></div>
            <button class="btn btn-hint" id="hintBtn" onclick="showHint()"><i class="fas fa-lightbulb"></i> Show Hint</button>
            <div class="nav-buttons">
                <button class="btn btn-secondary" id="prevBtn" onclick="prevQuestion()" disabled><i class="fas fa-chevron-left"></i> Prev</button>
                <button class="btn btn-primary" id="nextBtn" onclick="nextQuestion()">Next <i class="fas fa-chevron-right"></i></button>
            </div>
            <button class="btn btn-success" id="submitBtn" onclick="submitTest()" style="display:none"><i class="fas fa-check-circle"></i> Submit Test</button>
        </div>
        <div class="q-grid" id="questionGrid"></div>
    </div>
    <div class="footer-links" id="footerLinks"><a href="/privacy">Privacy</a> <a href="/terms">Terms</a> <a href="/about">About</a> <a href="/developer">Developer</a></div>
    <p class="copyright" id="copyrightText">&copy; 2026 OAU Exam CBT Practice</p>
</div>

<div class="calc-overlay" id="calcOverlay" onclick="if(event.target===this)toggleCalculator()">
    <div class="calc-box"><input type="text" id="calcDisplay" value="0" readonly><div class="calc-btns">
        <button class="calc-btn clr" onclick="clearCalc()">C</button><button class="calc-btn" onclick="appendCalc('(')">(</button><button class="calc-btn" onclick="appendCalc(')')">)</button><button class="calc-btn op" onclick="appendCalc('/')">/</button>
        <button class="calc-btn" onclick="appendCalc('7')">7</button><button class="calc-btn" onclick="appendCalc('8')">8</button><button class="calc-btn" onclick="appendCalc('9')">9</button><button class="calc-btn op" onclick="appendCalc('*')">×</button>
        <button class="calc-btn" onclick="appendCalc('4')">4</button><button class="calc-btn" onclick="appendCalc('5')">5</button><button class="calc-btn" onclick="appendCalc('6')">6</button><button class="calc-btn op" onclick="appendCalc('-')">−</button>
        <button class="calc-btn" onclick="appendCalc('1')">1</button><button class="calc-btn" onclick="appendCalc('2')">2</button><button class="calc-btn" onclick="appendCalc('3')">3</button><button class="calc-btn op" onclick="appendCalc('+')">+</button>
        <button class="calc-btn" onclick="appendCalc('0')">0</button><button class="calc-btn" onclick="appendCalc('.')">.</button><button class="calc-btn" onclick="backspaceCalc()">⌫</button><button class="calc-btn eq" onclick="calculateResult()">=</button>
    </div></div>
</div>

<div class="cheat-warning" id="cheatWarning">
    <div class="icon">⚠️</div>
    <h2>Warning!</h2>
    <p id="cheatMessage">Tab switch detected. Returning to your test tab.</p>
</div>

<nav class="bottom-nav" id="bottomNav">
    <a href="/app" class="nav-item"><i class="fas fa-home"></i><span>Home</span></a>
    <a href="/exam" class="nav-item"><i class="fas fa-pen"></i><span>Exam</span></a>
    <a href="/test" class="nav-item active"><i class="fas fa-flask"></i><span>Test</span></a>
    <a href="/ai" class="nav-item"><i class="fas fa-robot"></i><span>AI</span></a>
    <a href="/profile" class="nav-item"><i class="fas fa-user"></i><span>Me</span></a>
</nav>

<script>
    const API = 'https://oau-exam-api.onrender.com/api';
    const token = localStorage.getItem('oau_token');
    if (!token) { window.location.href = '/login'; }

    // ==================== THEME MANAGEMENT ====================
    let isDarkMode = true;
    
    function initTheme() {
        const savedTheme = localStorage.getItem('theme');
        if (savedTheme === 'light') {
            document.body.classList.add('light-mode');
            document.getElementById('themeToggleBtn').innerHTML = '<i class="fas fa-sun"></i>';
            isDarkMode = false;
        } else {
            document.body.classList.remove('light-mode');
            document.getElementById('themeToggleBtn').innerHTML = '<i class="fas fa-moon"></i>';
            isDarkMode = true;
        }
    }
    
    window.toggleThemeMode = function() {
        if (isDarkMode) {
            document.body.classList.add('light-mode');
            localStorage.setItem('theme', 'light');
            document.getElementById('themeToggleBtn').innerHTML = '<i class="fas fa-sun"></i>';
            isDarkMode = false;
        } else {
            document.body.classList.remove('light-mode');
            localStorage.setItem('theme', 'dark');
            document.getElementById('themeToggleBtn').innerHTML = '<i class="fas fa-moon"></i>';
            isDarkMode = true;
        }
        if (token) {
            fetch(API + '/auth/preferences', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
                body: JSON.stringify({ darkMode: !isDarkMode })
            }).catch(() => {});
        }
    };

    // ==================== PREMIUM BADGE ====================
    function updatePremiumBadge(isPremium) {
        const badge = document.getElementById('premiumBadge');
        if (isPremium) {
            badge.className = 'premium-badge-fixed';
            badge.innerHTML = '<i class="fas fa-crown"></i>';
        } else {
            badge.className = 'free-badge-fixed';
            badge.innerHTML = '<i class="fas fa-user"></i>';
        }
    }

    // ==================== FREE COURSES ====================
    const FREE_COURSES = [
        'CHM 102', 'MTH 102', 'GET 102', 'GST 111', 'GST 112',
        'ACC 102', 'AGR 102', 'ENG 102', 'EDU 102', 'ECO 102'
    ];

    function isFreeCourse(courseCode) { return FREE_COURSES.includes(courseCode); }

    let selectedFaculty = null, selectedLevel = null, selectedCourse = null, testSession = null;
    let calcExpression = '0', cheatWarned = false, isSubmitting = false, navLoading = false;
    let isPremium = false;
    let toastElement = null;
    let autoSaveInterval = null;

    // ==================== ACCESS CHECK ====================
    async function checkAccess() {
        try {
            const accessRes = await fetch(API + '/users/check', {
                headers: { 'Authorization': 'Bearer ' + token }
            });
            const accessData = await accessRes.json();
            isPremium = accessData.isPremium === true;
            updatePremiumBadge(isPremium);
            return isPremium;
        } catch(e) {
            isPremium = false;
            updatePremiumBadge(false);
            return false;
        }
    }

    function checkCourseAccess(courseCode) { return isPremium || isFreeCourse(courseCode); }

    function showUpgradeModal(message) {
        const modal = document.createElement('div');
        modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.95);z-index:1000;display:flex;align-items:center;justify-content:center;flex-direction:column;text-align:center;padding:20px';
        modal.innerHTML = `
            <div style="background:var(--card);border-radius:24px;padding:32px;max-width:340px;border:2px solid #f59e0b">
                <i class="fas fa-crown" style="font-size:3rem;color:#f59e0b;margin-bottom:16px;display:block"></i>
                <h2 style="color:var(--text);margin-bottom:12px">Upgrade Required</h2>
                <p style="color:var(--text2);margin-bottom:20px;font-size:.85rem">${message}</p>
                <p style="color:var(--text2);margin-bottom:16px;font-size:.75rem">💰 Upgrade to Premium for ₦2,000/semester</p>
                <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center">
                    <a href="/payment" style="background:linear-gradient(135deg,#f59e0b,#ef4444);color:#fff;padding:12px 24px;border-radius:30px;text-decoration:none;font-weight:600"><i class="fas fa-star"></i> Upgrade Now</a>
                    <button onclick="this.closest('div').parentElement.remove()" style="background:var(--border);color:var(--text);padding:12px 24px;border-radius:30px;border:none;cursor:pointer;font-weight:600">Cancel</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    // ==================== ANTI-CHEAT ====================
    let testActive = false;
    
    document.addEventListener('visibilitychange', () => {
        if (testActive && document.hidden) {
            if (!cheatWarned) {
                cheatWarned = true;
                document.getElementById('cheatMessage').textContent = '⚠️ Tab switch detected! This is your only warning.';
                document.getElementById('cheatWarning').classList.add('show');
                setTimeout(() => { document.getElementById('cheatWarning').classList.remove('show'); }, 4000);
            } else {
                document.getElementById('cheatMessage').textContent = '🚫 Test auto-submitted due to tab switch.';
                document.getElementById('cheatWarning').classList.add('show');
                setTimeout(() => { submitTest(true); }, 1500);
            }
        }
    });

    document.addEventListener('keydown', function(e) {
        if (testActive) {
            if (e.key === 'PrintScreen' || (e.ctrlKey && e.key === 'p')) {
                e.preventDefault();
                autoSubmitCheat('Screenshot detected');
            }
        }
    });

    document.addEventListener('contextmenu', function(e) { if (testActive) { e.preventDefault(); return false; } });

    function autoSubmitCheat(reason) {
        if (isSubmitting) return;
        document.getElementById('cheatMessage').textContent = '🚫 ' + reason + '! Auto-submitting...';
        document.getElementById('cheatWarning').classList.add('show');
        setTimeout(() => { submitTest(true); }, 1000);
    }

    window.addEventListener('popstate', function(e) {
        if (testActive && !isSubmitting) {
            history.pushState(null, '', window.location.href);
            if (!cheatWarned) {
                cheatWarned = true;
                document.getElementById('cheatMessage').textContent = '⚠️ Navigation blocked!';
                document.getElementById('cheatWarning').classList.add('show');
                setTimeout(() => { document.getElementById('cheatWarning').classList.remove('show'); }, 3000);
            } else {
                submitTest(true);
            }
        }
    });

    function hideNavigation() {
        document.getElementById('mainHeader').style.display = 'none';
        document.getElementById('footerLinks').style.display = 'none';
        document.getElementById('copyrightText').style.display = 'none';
        document.getElementById('bottomNav').style.display = 'none';
    }

    function showNavigation() {
        document.getElementById('mainHeader').style.display = 'flex';
        document.getElementById('footerLinks').style.display = 'flex';
        document.getElementById('copyrightText').style.display = 'block';
        document.getElementById('bottomNav').style.display = 'flex';
    }

    window.goToDashboard = function() {
        if (testActive && !isSubmitting) {
            if (confirm('You have a test in progress. Leave and lose progress?')) {
                if (testSession?.timer) clearInterval(testSession.timer);
                testActive = false;
                window.location.href = '/app';
            }
        } else {
            window.location.href = '/app';
        }
    };

    // ==================== CALCULATOR ====================
    window.toggleCalculator = function() { document.getElementById('calcOverlay').classList.toggle('show'); };
    function appendCalc(val) { if (calcExpression === '0' && !isNaN(val)) calcExpression = val; else calcExpression += val === '*' ? '*' : val; document.getElementById('calcDisplay').value = calcExpression.replace(/\*/g,'×'); }
    function clearCalc() { calcExpression = '0'; document.getElementById('calcDisplay').value = '0'; }
    function backspaceCalc() { calcExpression = calcExpression.slice(0, -1) || '0'; document.getElementById('calcDisplay').value = calcExpression.replace(/\*/g,'×'); }
    function calculateResult() { try { const result = eval(calcExpression); calcExpression = result.toString(); document.getElementById('calcDisplay').value = result; } catch(e) { document.getElementById('calcDisplay').value = 'Error'; calcExpression = '0'; } }
    window.appendCalc = appendCalc; window.clearCalc = clearCalc; window.backspaceCalc = backspaceCalc; window.calculateResult = calculateResult;

    // ==================== NAVIGATION ====================
    window.goToScreen = function(id) { document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden')); document.getElementById(id).classList.remove('hidden'); window.scrollTo(0, 0); };

    const FACULTY_ICONS = {'Agriculture':'fa-tractor','Arts':'fa-palette','Law':'fa-gavel','Science':'fa-flask','Social Sciences':'fa-users','Education':'fa-chalkboard-teacher','Pharmacy':'fa-prescription','Technology':'fa-microchip','Administration':'fa-briefcase','Environmental Design and Management':'fa-building','Basic Medical Sciences':'fa-heartbeat','Clinical Sciences':'fa-stethoscope','Dentistry':'fa-tooth','Computing':'fa-laptop-code','General Studies':'fa-language'};

    async function loadFaculties() {
        const grid = document.getElementById('facultyGrid');
        const seeMoreDiv = document.getElementById('seeMoreLink');
        try { 
            const res = await fetch(API + '/admin/faculties'); 
            const data = await res.json(); 
            const faculties = data.faculties || [];
            if (faculties.length) {
                grid.innerHTML = faculties.map(f => `<div class="faculty-card" onclick="selectFaculty('${f.name.replace(/'/g, "\\'")}')"><i class="fas ${FACULTY_ICONS[f.name]||'fa-building'}"></i><h3>${f.name}</h3><span class="count">${f.totalCourses} courses</span></div>`).join('');
                grid.classList.add('collapsed');
                seeMoreDiv.style.display = faculties.length > 4 ? 'block' : 'none';
            } else {
                grid.innerHTML = '<div class="loading-spin"><p>No faculties.</p></div>';
                seeMoreDiv.style.display = 'none';
            }
        } catch(e) { grid.innerHTML = '<div class="loading-spin"><p>Error loading faculties.</p></div>'; }
    }
    
    window.toggleFacultyGrid = function() {
        const grid = document.getElementById('facultyGrid');
        const btn = document.querySelector('#seeMoreLink button');
        if (grid.classList.contains('collapsed')) {
            grid.classList.remove('collapsed');
            if (btn) btn.innerHTML = '<i class="fas fa-chevron-up"></i> See Less';
        } else {
            grid.classList.add('collapsed');
            if (btn) btn.innerHTML = '<i class="fas fa-chevron-down"></i> See More';
        }
    };

    window.selectFaculty = function(name) { selectedFaculty = name; document.getElementById('levelTitle').textContent = `${name} - Select Level`; goToScreen('levelScreen'); loadLevels(); };

    async function loadLevels() {
        const grid = document.getElementById('levelGrid'); grid.innerHTML = '<div class="loading-spin"><i class="fas fa-spinner"></i></div>';
        try { const res = await fetch(API + '/admin/available-levels'); const data = await res.json(); const levels = data.levels || []; grid.innerHTML = ['100','200','300','400','500','600'].map(l => `<div class="level-card ${levels.includes(l)?'':'locked'}" onclick="${levels.includes(l)?`selectLevel('${l}')`:''}"><i class="fas fa-layer-group"></i><h4>${l} Level</h4><span class="badge ${levels.includes(l)?'badge-ok':'badge-wait'}">${levels.includes(l)?'✅ Available':'⏳ Soon'}</span></div>`).join(''); } catch(e) { grid.innerHTML = '<p style="color:var(--text2);text-align:center">Error</p>'; }
    }

    window.selectLevel = function(level) { selectedLevel = level; document.getElementById('coursePageTitle').textContent = `${selectedFaculty} - ${level} Level Tests`; goToScreen('courseScreen'); loadCourses(); };

    async function loadCourses() {
        const container = document.getElementById('coursesContainer'); container.innerHTML = '<div class="loading-spin"><i class="fas fa-spinner"></i><p>Loading...</p></div>';
        try {
            const res = await fetch(`${API}/admin/faculty-courses/${encodeURIComponent(selectedFaculty)}/${selectedLevel}`);
            const data = await res.json();
            let firstSem = data.firstSemester || [];
            let secondSem = data.secondSemester || [];
            if (!isPremium) {
                const infoHtml = `<div class="info-banner"><p><i class="fas fa-info-circle"></i> 📚 Free plan includes 10 courses. Upgrade to Premium (₦2,000) for ALL courses!</p></div>`;
                const existingBanner = document.querySelector('.info-banner');
                if (!existingBanner && (firstSem.length > 0 || secondSem.length > 0)) {
                    document.getElementById('coursePageTitle').insertAdjacentHTML('afterend', infoHtml);
                }
            }
            let html = '';
            if (firstSem.length) { html += '<div class="semester-label"><i class="fas fa-sun"></i> First Semester</div><div class="courses-grid">'; firstSem.forEach(c => { html += makeCourseCard(c); }); html += '</div>'; }
            if (secondSem.length) { html += '<div class="semester-label"><i class="fas fa-moon"></i> Second Semester</div><div class="courses-grid">'; secondSem.forEach(c => { html += makeCourseCard(c); }); html += '</div>'; }
            container.innerHTML = html || '<p style="color:var(--text2);text-align:center;padding:40px">No courses yet.</p>';
        } catch(e) { container.innerHTML = '<p style="color:var(--text2);text-align:center">Error</p>'; }
    }

    function makeCourseCard(c) {
        const t = c.theme || { gradient: 'linear-gradient(135deg, #7c3aed, #a78bfa)', icon: 'fa-flask', textColor: '#ffffff' };
        const isFree = isFreeCourse(c.code);
        const isLocked = !isPremium && !isFree;
        const badge = isFree ? '<span class="free-badge">✓ Free</span>' : (isLocked ? '<span class="premium-badge">Premium</span>' : '');
        return `<div class="course-card ${isLocked ? 'locked' : ''}" style="background:${t.gradient}" onclick="${isLocked ? `showUpgradeModal('This course (${c.code}) requires Premium access.')` : `openEntry('${c.code}')`}">${badge}<i class="fas ${t.icon}" style="color:${t.textColor};font-size:clamp(1.2rem,2.5vw,1.8rem)"></i><span class="code" style="color:${t.textColor}">${c.code}</span><span class="name" style="color:${t.textColor}">${c.name}</span></div>`;
    }

    window.openEntry = async function(code) {
        if (!checkCourseAccess(code)) { showUpgradeModal(`This course (${code}) requires Premium access.`); return; }
        selectedCourse = code; goToScreen('entryScreen'); document.getElementById('entryContent').innerHTML = '<div class="loading-spin"><i class="fas fa-spinner"></i><p>Loading...</p></div>';
        try { 
            const res = await fetch(`${API}/admin/course-detail/${encodeURIComponent(code)}`); 
            const data = await res.json(); 
            const c = data.course; 
            const t = c.theme || { gradient: 'linear-gradient(135deg, #7c3aed, #a78bfa)', icon: 'fa-flask', textColor: '#ffffff' }; 
            let upgradeNote = '';
            if (!isPremium && isFreeCourse(code)) {
                upgradeNote = `<div class="info-banner" style="margin-top:16px;background:rgba(16,185,129,0.1);border-color:#10b981"><p style="color:#10b981"><i class="fas fa-check-circle"></i> ✅ Free course! Enjoy unlimited access.</p></div>`;
            }
            document.getElementById('entryContent').innerHTML = `<div class="entry-card"><div class="icon"><i class="fas ${t.icon}" style="font-size:clamp(2.5rem,5vw,4rem);background:${t.gradient};-webkit-background-clip:text;-webkit-text-fill-color:transparent"></i></div><h1>${c.code}</h1><p>${c.name}</p><div class="stat-row"><span class="stat-badge">📚 ${c.testSettings.numberOfQuestions} Questions</span><span class="stat-badge">⏱️ ${c.testSettings.timeLimit} Minutes</span><span class="stat-badge">📦 ${c.questionCounts.test} Available</span></div><div class="hint-notice"><i class="fas fa-lightbulb"></i> Hints available for each question</div><button class="btn btn-start" id="startTestBtn" onclick="startTest()" ${!c.testReady?'disabled':''}><i class="fas fa-play-circle"></i> ${c.testReady?'START TEST':'NOT ENOUGH QUESTIONS'}</button><p style="color:var(--text2);font-size:.75rem;margin-top:12px">${c.testReady?'✅ Ready':`⚠️ Need ${c.testSettings.numberOfQuestions - c.questionCounts.test} more`}</p>${upgradeNote}</div>`; 
        } catch(e) { document.getElementById('entryContent').innerHTML = '<p style="color:var(--danger);text-align:center">Error loading course</p>'; }
    };

    // ==================== START TEST ====================
    window.startTest = async function() {
        if (!selectedCourse) return;
        const btn = document.getElementById('startTestBtn');
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading...';
        btn.disabled = true;
        try {
            const res = await fetch(`${API}/admin/questions/${encodeURIComponent(selectedCourse)}/test`);
            const data = await res.json();
            if (!data.questions?.length) { alert('No test questions for ' + selectedCourse); btn.innerHTML = '<i class="fas fa-play-circle"></i> START TEST'; btn.disabled = false; return; }
            const settings = data.courseSettings;
            const questions = shuffleArray(data.questions).slice(0, settings.required);
            testSession = { courseCode: selectedCourse, questions, answers: new Array(questions.length).fill(null), timeLimit: settings.timeLimit, timeLeft: settings.timeLimit * 60, currentIndex: 0, timer: null, startTime: Date.now(), sessionId: Date.now() + '_' + Math.random().toString(36).substring(2, 8) };
            
            const sessionData = { courseCode: selectedCourse, questions, answers: new Array(questions.length).fill(null), timeLimit: settings.timeLimit, timeLeft: settings.timeLimit * 60, currentIndex: 0, startTime: Date.now(), sessionId: testSession.sessionId, expiresAt: Date.now() + (5 * 60 * 1000) };
            sessionStorage.setItem('activeTest', JSON.stringify(sessionData));
            
            document.getElementById('testCourseTitle').textContent = `🧪 ${selectedCourse}`;
            document.getElementById('testMeta').textContent = `${questions.length} Questions • ${settings.timeLimit} min`;
            document.getElementById('timerDisplay').textContent = `${settings.timeLimit}:00`;
            document.getElementById('timerDisplay').classList.remove('warning','danger');
            testActive = true; cheatWarned = false; isSubmitting = false;
            hideNavigation();
            goToScreen('testScreen');
            renderQuestion(); startTimer(); renderGrid();
            history.pushState(null, '', window.location.href);
            startAutoSave();
        } catch(e) { alert('Failed: ' + e.message); btn.innerHTML = '<i class="fas fa-play-circle"></i> START TEST'; btn.disabled = false; }
    };

    function startAutoSave() {
        if (autoSaveInterval) clearInterval(autoSaveInterval);
        autoSaveInterval = setInterval(() => {
            if (testSession && testActive) {
                sessionStorage.setItem('activeTest', JSON.stringify({
                    courseCode: testSession.courseCode, questions: testSession.questions, answers: testSession.answers,
                    timeLimit: testSession.timeLimit, timeLeft: testSession.timeLeft, currentIndex: testSession.currentIndex,
                    startTime: testSession.startTime, sessionId: testSession.sessionId, expiresAt: Date.now() + (5 * 60 * 1000)
                }));
            }
        }, 10000);
    }

    // ==================== SUBMIT ====================
    function showSubmissionToast(message) {
        if (toastElement) toastElement.remove();
        toastElement = document.createElement('div');
        toastElement.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:linear-gradient(135deg,#7c3aed,#a78bfa);color:white;padding:12px 24px;border-radius:50px;font-size:14px;font-weight:600;z-index:1000;box-shadow:0 4px 20px rgba(0,0,0,0.3);display:flex;align-items:center;gap:10px;white-space:nowrap';
        toastElement.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${message}`;
        document.body.appendChild(toastElement);
    }

    function hideSubmissionToast() { if (toastElement) { toastElement.remove(); toastElement = null; } }

    async function attemptSubmission(submissionData, isRetry = false) {
        if (!isRetry) showSubmissionToast('Submitting your test... Please wait.');
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 30000);
            const response = await fetch(API + '/tests/session/submit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
                body: JSON.stringify({
                    courseCode: submissionData.courseCode,
                    correctCount: submissionData.correctCount,
                    totalQuestions: submissionData.totalQuestions,
                    percentage: submissionData.percentage,
                    timeSpent: submissionData.timeSpent,
                    mode: 'test',
                    sessionId: submissionData.sessionId
                }),
                signal: controller.signal
            });
            clearTimeout(timeoutId);
            if (response.ok) {
                console.log('✅ Test submission successful');
                localStorage.removeItem('pendingTestSubmission');
                hideSubmissionToast();
                const questionsForReview = submissionData.questions.map((q, i) => ({
                    text: q.text, options: q.options, correctOption: q.correctOption,
                    userAnswer: submissionData.answers[i], explanation: q.explanation || ''
                }));
                sessionStorage.setItem('testResult', JSON.stringify({
                    course: submissionData.courseCode, correctCount: submissionData.correctCount,
                    totalQuestions: submissionData.totalQuestions, percentage: submissionData.percentage,
                    timeSpent: submissionData.timeSpent, mode: 'test', questions: questionsForReview
                }));
                showNavigation();
                window.location.href = '/submit';
            } else {
                throw new Error(`Server responded with ${response.status}`);
            }
        } catch (error) {
            console.error('❌ Test submission error:', error);
            const pending = JSON.parse(localStorage.getItem('pendingTestSubmission') || '{}');
            if (pending.retryCount < 5 && Date.now() < pending.expiresAt) {
                pending.retryCount = (pending.retryCount || 0) + 1;
                const delay = Math.min(1000 * Math.pow(2, pending.retryCount), 30000);
                localStorage.setItem('pendingTestSubmission', JSON.stringify(pending));
                showSubmissionToast(`Retrying (attempt ${pending.retryCount}/5)...`);
                setTimeout(() => attemptSubmission(submissionData, true), delay);
            } else {
                localStorage.removeItem('pendingTestSubmission');
                hideSubmissionToast();
                alert('❌ Failed to submit test. Please check your connection.');
                showNavigation();
                window.location.href = '/app';
            }
        }
    }

    window.submitTest = function() {
        if (!testSession || isSubmitting) return;
        isSubmitting = true;
        if (testSession.timer) clearInterval(testSession.timer);
        if (autoSaveInterval) clearInterval(autoSaveInterval);
        testActive = false;
        const timeSpent = Date.now() - testSession.startTime;
        let correctCount = 0;
        testSession.questions.forEach((q, i) => { if (testSession.answers[i] === q.correctOption) correctCount++; });
        const totalQuestions = testSession.questions.length;
        const percentage = Math.round((correctCount / totalQuestions) * 100);
        const submissionData = { sessionId: testSession.sessionId, courseCode: testSession.courseCode, correctCount, totalQuestions, percentage, timeSpent, answers: testSession.answers, questions: testSession.questions, submittedAt: Date.now() };
        localStorage.setItem('pendingTestSubmission', JSON.stringify({ data: submissionData, expiresAt: Date.now() + (5 * 60 * 1000), retryCount: 0 }));
        sessionStorage.removeItem('activeTest');
        attemptSubmission(submissionData);
    };

    function shuffleArray(arr) { const s = [...arr]; for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; } return s; }

    function renderQuestion() {
        if (!testSession) return;
        const q = testSession.questions[testSession.currentIndex], idx = testSession.currentIndex, total = testSession.questions.length;
        document.getElementById('qCounter').textContent = `Question ${idx + 1} of ${total}`;
        document.getElementById('qText').innerHTML = q.text;
        document.getElementById('optionsArea').innerHTML = q.options.map((opt, i) => `<div class="opt ${testSession.answers[idx]===i?'selected':''}" onclick="window.selectAnswer(${i})"><span class="opt-prefix">${String.fromCharCode(65+i)}.</span><span>${opt}</span></div>`).join('');
        document.getElementById('hintBox').classList.remove('show');
        document.getElementById('prevBtn').disabled = idx === 0;
        const last = idx === total - 1;
        document.getElementById('nextBtn').style.display = last ? 'none' : 'inline-flex';
        document.getElementById('submitBtn').style.display = last ? 'block' : 'none';
        // Re-render MathJax
        if (window.MathJax) {
            MathJax.typesetPromise([document.getElementById('qText'), document.getElementById('optionsArea')]).catch(console.error);
        }
    }

    function renderGrid() { document.getElementById('questionGrid').innerHTML = testSession.questions.map((_, i) => `<div class="grid-btn ${testSession.answers[i]!==null?'answered':''} ${i===testSession.currentIndex?'current':''}" onclick="jumpTo(${i})">${i+1}</div>`).join(''); }

    window.selectAnswer = function(i) { if (!testSession || navLoading) return; testSession.answers[testSession.currentIndex] = i; renderQuestion(); renderGrid(); };
    window.jumpTo = function(i) { if (navLoading) return; testSession.currentIndex = i; renderQuestion(); renderGrid(); };
    window.prevQuestion = function() { if (navLoading || testSession.currentIndex <= 0) return; navLoading = true; setTimeout(() => { testSession.currentIndex--; renderQuestion(); renderGrid(); navLoading = false; }, 150); };
    window.nextQuestion = function() { if (navLoading || testSession.currentIndex >= testSession.questions.length - 1) return; navLoading = true; setTimeout(() => { testSession.currentIndex++; renderQuestion(); renderGrid(); navLoading = false; }, 150); };
    
    window.showHint = function() {
        const q = testSession.questions[testSession.currentIndex];
        document.getElementById('hintText').innerHTML = q.hint || 'Think carefully! Eliminate wrong answers first.';
        document.getElementById('hintBox').classList.add('show');
        if (window.MathJax) MathJax.typesetPromise([document.getElementById('hintText')]).catch(console.error);
    };

    function startTimer() { if (testSession.timer) clearInterval(testSession.timer); const d = document.getElementById('timerDisplay'); testSession.timer = setInterval(() => { if (testSession.timeLeft <= 0) { clearInterval(testSession.timer); submitTest(true); return; } testSession.timeLeft--; const m = Math.floor(testSession.timeLeft/60), s = testSession.timeLeft%60; d.textContent = `${m}:${s.toString().padStart(2,'0')}`; d.classList.remove('warning','danger'); if (testSession.timeLeft <= 60) d.classList.add('danger'); else if (testSession.timeLeft <= 300) d.classList.add('warning'); }, 1000); }

    window.quitTest = function() { if (confirm('Quit? Progress lost.')) { if (testSession?.timer) clearInterval(testSession.timer); if (autoSaveInterval) clearInterval(autoSaveInterval); testActive = false; showNavigation(); location.reload(); }};

    function checkForActiveTest() {
        const savedTest = sessionStorage.getItem('activeTest');
        if (savedTest && !testSession) {
            const test = JSON.parse(savedTest);
            if (Date.now() < test.expiresAt) {
                testSession = { courseCode: test.courseCode, questions: test.questions, answers: test.answers, timeLimit: test.timeLimit, timeLeft: test.timeLeft, currentIndex: test.currentIndex, timer: null, startTime: test.startTime, sessionId: test.sessionId };
                document.getElementById('testCourseTitle').textContent = `🧪 ${test.courseCode}`;
                document.getElementById('testMeta').textContent = `${test.questions.length} Questions • ${test.timeLimit} min`;
                const mins = Math.floor(test.timeLeft / 60), secs = test.timeLeft % 60;
                document.getElementById('timerDisplay').textContent = `${mins}:${secs.toString().padStart(2,'0')}`;
                testActive = true; cheatWarned = false; isSubmitting = false;
                hideNavigation(); goToScreen('testScreen');
                renderQuestion(); startTimer(); renderGrid();
                startAutoSave();
                showSubmissionToast('Test recovered! Continue where you left off.');
                setTimeout(hideSubmissionToast, 3000);
            } else { sessionStorage.removeItem('activeTest'); }
        }
    }

    async function init() {
        initTheme();
        await checkAccess();
        loadFaculties();
        checkForActiveTest();
    }
    
    init();
</script>
</body>
</html>
