<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=yes">
    <title>Results • OAU Exam Plug</title>
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/css/all.min.css">
    <style>
        *{margin:0;padding:0;box-sizing:border-box;font-family:'Segoe UI','Inter',sans-serif}
        :root{--primary:#5b7fff;--primary-dark:#4a6aee;--success:#10b981;--warning:#f59e0b;--danger:#ef4444;--bg:#0f172a;--card:#1e293b;--border:#334155;--text:#f1f5f9;--text2:#94a3b8}
        body{background:var(--bg);min-height:100vh;color:var(--text);padding-bottom:100px}
        @keyframes fadeIn{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:translateY(0)}}
        @keyframes scoreReveal{0%{transform:scale(0);opacity:0}50%{transform:scale(1.1)}100%{transform:scale(1);opacity:1}}
        @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
        
        .header{background:rgba(15,23,42,.95);backdrop-filter:blur(10px);padding:14px 20px;display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;z-index:100;border-bottom:1px solid var(--border)}
        .header .logo{display:flex;align-items:center;gap:8px;font-weight:700;font-size:1.1rem;color:var(--text);text-decoration:none}
        .back-link{color:var(--text);text-decoration:none;display:flex;align-items:center;gap:6px;font-size:.9rem}
        
        .container{max-width:650px;margin:0 auto;padding:20px 16px}
        
        .results-card{background:var(--card);border-radius:28px;padding:35px 24px;text-align:center;border:2px solid var(--primary);animation:fadeIn .6s ease}
        .results-card.passed{border-color:var(--success)}
        .results-card.failed{border-color:var(--warning)}
        
        .result-icon{font-size:3.5rem;margin-bottom:10px;animation:scoreReveal .8s ease}
        .result-icon.passed{color:var(--success)}
        .result-icon.failed{color:var(--warning)}
        .result-title{font-size:1.3rem;margin-bottom:4px;color:var(--text)}
        .result-course{color:var(--text2);font-size:.9rem;margin-bottom:6px}
        .result-mode{display:inline-block;padding:4px 12px;border-radius:20px;font-size:.7rem;font-weight:600;margin-bottom:20px}
        .result-mode.exam{background:#dbeafe;color:#1e40af}
        .result-mode.test{background:#ede9fe;color:#6d28d9}
        
        .score-circle{width:170px;height:170px;border-radius:50%;margin:20px auto;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;animation:scoreReveal .8s ease;background:linear-gradient(135deg, var(--primary), var(--primary-dark))}
        .score-circle.passed{background:linear-gradient(135deg, #059669, #10b981)}
        .score-circle.failed{background:linear-gradient(135deg, #d97706, #f59e0b)}
        .score-percent{font-size:3rem;font-weight:800;line-height:1}
        .score-grade{font-size:1.5rem;font-weight:600}
        .score-details{color:var(--text);margin:15px 0;font-size:1.1rem}
        .encouragement{padding:16px;border-radius:14px;margin:15px 0;font-style:italic;font-size:.9rem}
        .encouragement.great{background:rgba(16,185,129,.1);color:#10b981;border:1px solid rgba(16,185,129,.3)}
        .encouragement.good{background:rgba(91,127,255,.1);color:#8fa3ff;border:1px solid rgba(91,127,255,.3)}
        .encouragement.okay{background:rgba(245,158,11,.1);color:#f59e0b;border:1px solid rgba(245,158,11,.3)}
        .encouragement.keep{background:rgba(239,68,68,.1);color:#fca5a5;border:1px solid rgba(239,68,68,.3)}
        .time-spent{color:var(--text2);font-size:.85rem;margin:10px 0;display:flex;align-items:center;justify-content:center;gap:6px}
        
        .results-actions{display:flex;gap:12px;margin-top:25px;flex-wrap:wrap}
        .results-btn{flex:1;min-width:140px;padding:16px;border-radius:14px;font-weight:700;text-decoration:none;text-align:center;cursor:pointer;border:none;font-size:.9rem;transition:all .2s;display:flex;align-items:center;justify-content:center;gap:8px}
        .results-btn.primary{background:var(--primary);color:#fff}
        .results-btn.secondary{background:var(--border);color:var(--text)}
        
        .review-card{background:var(--card);border-radius:20px;padding:22px 18px;margin-top:20px;border:1px solid var(--border);animation:fadeIn .6s ease}
        .review-card h3{color:var(--text);margin-bottom:15px;display:flex;align-items:center;gap:8px;font-size:1rem}
        .review-item{background:var(--bg);border:1px solid var(--border);border-radius:14px;padding:16px;margin-bottom:10px}
        .review-q{color:var(--text);font-weight:600;margin-bottom:8px;font-size:.9rem}
        .review-opt{padding:8px 12px;border-radius:8px;font-size:.82rem;display:flex;align-items:center;gap:8px;margin-bottom:3px}
        .review-opt.correct{background:rgba(16,185,129,.15);color:#10b981;border:1px solid rgba(16,185,129,.3)}
        .review-opt.wrong{background:rgba(239,68,68,.15);color:#ef4444;border:1px solid rgba(239,68,68,.3)}
        .review-opt.neutral{background:rgba(148,163,184,.1);color:var(--text2)}
        .review-explanation{color:var(--text2);font-size:.78rem;margin-top:6px;padding-top:6px;border-top:1px solid var(--border)}
        
        .toggle-review{width:100%;padding:14px;background:transparent;border:1px solid var(--border);border-radius:14px;color:var(--text2);cursor:pointer;font-size:.85rem;margin-top:15px;transition:all .2s}
        .toggle-review:hover{border-color:var(--primary);color:var(--text)}
        
        .loading-spin{text-align:center;padding:60px 20px;color:var(--text2)}
        .loading-spin i{font-size:2rem;animation:spin 1s linear infinite;display:block;margin-bottom:10px}
        .error-card{text-align:center;padding:40px 20px}
        .error-card i{font-size:3rem;color:var(--danger);margin-bottom:15px}
        
        .footer-links{display:flex;justify-content:center;gap:20px;padding:20px 0;flex-wrap:wrap;border-top:1px solid var(--border);margin-top:30px}
        .footer-links a{color:var(--text2);text-decoration:none;font-size:.78rem}
        .copyright{text-align:center;color:var(--text2);font-size:.7rem;padding-bottom:20px}
        
        .bottom-nav{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,.98);padding:10px 20px;border-radius:50px;display:flex;gap:8px;z-index:98;border:1px solid var(--border)}
        .nav-item{display:flex;flex-direction:column;align-items:center;padding:6px 12px;border-radius:30px;color:var(--text2);text-decoration:none;font-size:.65rem}
        .nav-item i{font-size:1.1rem;margin-bottom:2px}
        .nav-item.active{background:var(--primary);color:#fff}
    </style>
</head>
<body>

<header class="header">
    <a href="/app" class="logo"><span>🎓</span><span>OAU Exam Plug</span></a>
    <a href="/app" class="back-link"><i class="fas fa-arrow-left"></i> Dashboard</a>
</header>

<div class="container">
    <div id="loadingState" class="loading-spin">
        <i class="fas fa-spinner"></i>
        <p>Loading your results...</p>
    </div>

    <div id="errorState" class="error-card" style="display:none">
        <i class="fas fa-exclamation-circle"></i>
        <h2 id="errorTitle">No Results Found</h2>
        <p id="errorMessage">No score ID provided. Please take an exam or test first.</p>
        <a href="/app" class="results-btn primary" style="display:inline-flex;text-decoration:none;margin-top:20px">
            <i class="fas fa-home"></i> Go to Dashboard
        </a>
    </div>

    <div id="resultsContent" style="display:none">
        <div class="results-card" id="resultsCard">
            <div class="result-icon" id="resultIcon">🎉</div>
            <h2 class="result-title" id="resultTitle">Completed!</h2>
            <p class="result-course" id="resultCourse"></p>
            <span class="result-mode" id="resultModeBadge"></span>
            
            <div class="score-circle" id="scoreCircle">
                <span class="score-percent" id="scorePercent">0%</span>
                <span class="score-grade" id="gradeLetter">F</span>
            </div>
            
            <div class="score-details" id="scoreDetails">0/0 correct</div>
            <div class="encouragement" id="encouragementMsg"></div>
            <div class="time-spent"><i class="fas fa-clock"></i> <span id="timeSpent">0m 0s</span></div>
            
            <div class="results-actions">
                <a href="/exam" class="results-btn primary"><i class="fas fa-pen"></i> New Exam</a>
                <a href="/test" class="results-btn secondary"><i class="fas fa-flask"></i> New Test</a>
                <a href="/app" class="results-btn secondary"><i class="fas fa-home"></i> Dashboard</a>
            </div>
        </div>
        
        <button class="toggle-review" onclick="toggleReview()"><i class="fas fa-chevron-down"></i> Review Questions</button>
        <div id="reviewSection" style="display:none">
            <div class="review-card">
                <h3><i class="fas fa-list-check"></i> Question Review</h3>
                <div id="reviewList"></div>
            </div>
        </div>
        
        <div class="footer-links"><a href="/privacy">Privacy</a> <a href="/terms">Terms</a> <a href="/about">About</a> <a href="/developer">Developer</a></div>
        <p class="copyright">&copy; 2026 OAU Exam Plug by FrancisTech</p>
    </div>
</div>

<nav class="bottom-nav">
    <a href="/app" class="nav-item"><i class="fas fa-home"></i><span>Home</span></a>
    <a href="/exam" class="nav-item"><i class="fas fa-pen"></i><span>Exam</span></a>
    <a href="/test" class="nav-item"><i class="fas fa-flask"></i><span>Test</span></a>
    <a href="/profile" class="nav-item"><i class="fas fa-user"></i><span>Me</span></a>
</nav>

<script>
    const API = 'https://oau-exam-api.onrender.com/api';
    const token = localStorage.getItem('oau_token');
    if (!token) { window.location.href = '/login'; }

    const params = new URLSearchParams(window.location.search);
    const scoreId = params.get('id');

    if (!scoreId) {
        document.getElementById('loadingState').style.display = 'none';
        document.getElementById('errorState').style.display = 'block';
    } else {
        loadScore();
    }

    async function loadScore() {
        try {
            const res = await fetch(`${API}/admin/score/${scoreId}`, {
                headers: { 'Authorization': 'Bearer ' + token }
            });
            const data = await res.json();
            
            if (!data.success) throw new Error(data.error || 'Score not found');
            
            const s = data.score;
            document.getElementById('loadingState').style.display = 'none';
            document.getElementById('resultsContent').style.display = 'block';
            
            const passed = s.percentage >= 50;
            const grade = s.percentage >= 70 ? 'A' : s.percentage >= 60 ? 'B' : s.percentage >= 50 ? 'C' : s.percentage >= 45 ? 'D' : 'F';
            
            document.getElementById('resultsCard').classList.add(passed ? 'passed' : 'failed');
            document.getElementById('resultIcon').className = 'result-icon ' + (passed ? 'passed' : 'failed');
            document.getElementById('resultIcon').textContent = passed ? '🎉' : '📚';
            document.getElementById('resultTitle').textContent = s.mode === 'test' ? 'Test Completed!' : 'Exam Completed!';
            document.getElementById('resultCourse').textContent = s.courseCode;
            
            const badge = document.getElementById('resultModeBadge');
            badge.className = 'result-mode ' + s.mode;
            badge.textContent = s.mode === 'test' ? '🧪 Test Mode' : '📝 Exam Mode';
            
            document.getElementById('scoreCircle').className = 'score-circle ' + (passed ? 'passed' : 'failed');
            document.getElementById('scorePercent').textContent = s.percentage + '%';
            document.getElementById('gradeLetter').textContent = grade;
            document.getElementById('scoreDetails').textContent = s.score + '/' + s.total + ' correct';
            
            const enc = document.getElementById('encouragementMsg');
            enc.className = 'encouragement';
            if (s.percentage >= 70) { enc.className += ' great'; enc.textContent = '🎉 Excellent! You\'re well prepared!'; }
            else if (s.percentage >= 60) { enc.className += ' good'; enc.textContent = '👍 Good job! Keep practicing!'; }
            else if (s.percentage >= 50) { enc.className += ' okay'; enc.textContent = '📚 Nice effort! Review and try again!'; }
            else { enc.className += ' keep'; enc.textContent = '💪 Keep practicing! You\'ll improve!'; }
            
            const mins = Math.floor(s.timeSpent / 60000);
            const secs = Math.floor((s.timeSpent % 60000) / 1000);
            document.getElementById('timeSpent').textContent = mins + 'm ' + secs + 's';
            
            // Review
            const reviewList = document.getElementById('reviewList');
            if (s.questions && s.answers) {
                reviewList.innerHTML = s.questions.map((q, i) => {
                    const userAns = s.answers[i];
                    const isCorrect = userAns === q.correctOption;
                    let opts = q.options.map((opt, oi) => {
                        let cls = 'neutral', ic = '<i class="fas fa-circle" style="opacity:.3;font-size:.5rem"></i>';
                        if (oi === q.correctOption && oi === userAns) { cls = 'correct'; ic = '<i class="fas fa-check-circle"></i>'; }
                        else if (oi === q.correctOption) { cls = 'correct'; ic = '<i class="fas fa-check"></i>'; }
                        else if (oi === userAns && !isCorrect) { cls = 'wrong'; ic = '<i class="fas fa-times-circle"></i>'; }
                        return `<div class="review-opt ${cls}">${ic} ${String.fromCharCode(65+oi)}. ${opt}</div>`;
                    }).join('');
                    return `<div class="review-item"><div class="review-q">${i+1}. ${q.text}</div><div>${opts}</div>${q.explanation ? `<div class="review-explanation"><i class="fas fa-lightbulb"></i> ${q.explanation}</div>` : ''}</div>`;
                }).join('');
            }
            
            // Nav active
            const navs = document.querySelectorAll('.nav-item');
            navs.forEach(n => n.classList.remove('active'));
            const activeNav = document.querySelector(`a[href="/${s.mode === 'test' ? 'test' : 'exam'}"]`);
            if (activeNav) activeNav.classList.add('active');
            
        } catch(e) {
            document.getElementById('loadingState').style.display = 'none';
            document.getElementById('errorState').style.display = 'block';
            document.getElementById('errorMessage').textContent = e.message;
        }
    }

    window.toggleReview = function() {
        const sec = document.getElementById('reviewSection');
        const btn = document.querySelector('.toggle-review');
        if (sec.style.display === 'none' || !sec.style.display) {
            sec.style.display = 'block';
            btn.querySelector('i').className = 'fas fa-chevron-up';
            sec.scrollIntoView({ behavior: 'smooth' });
        } else {
            sec.style.display = 'none';
            btn.querySelector('i').className = 'fas fa-chevron-down';
        }
    };
</script>
</body>
</html>
