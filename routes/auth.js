<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=yes, viewport-fit=cover">
    <title>Login • OAU Exam CBT Practice</title>
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/css/all.min.css">
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <style>
        :root{--bg:#06060b;--surface:#0f0f18;--surface2:#161622;--border:#222230;--text:#f1f5f9;--text2:#94a3b8;--accent:#6366f1;--accent2:#8b5cf6;--green:#10b981;--red:#ef4444;--gradient:linear-gradient(135deg,#6366f1,#8b5cf6)}
        *{margin:0;padding:0;box-sizing:border-box}
        body{font-family:'Inter',sans-serif;background:var(--bg);min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
        @keyframes fadeUp{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:translateY(0)}}
        @keyframes gradientShift{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}
        
        .login-wrapper{max-width:440px;width:100%;animation:fadeUp .5s ease}
        .login-card{background:var(--surface);border:1px solid var(--border);border-radius:20px;padding:36px 28px;text-align:center}
        .login-card .icon{font-size:2.8rem;margin-bottom:12px}
        .login-card h2{font-size:1.3rem;font-weight:700;margin-bottom:4px;color:var(--text)}
        .login-card p{color:var(--text2);font-size:.85rem;margin-bottom:24px}
        
        .form-group{margin-bottom:16px;text-align:left}
        .form-group label{display:block;margin-bottom:6px;font-weight:600;font-size:.8rem;color:var(--text2)}
        .form-group input{width:100%;padding:13px 16px;background:var(--bg);border:2px solid var(--border);border-radius:12px;color:var(--text);font-size:.9rem;font-family:inherit;transition:all .2s}
        .form-group input:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px rgba(99,102,241,.1)}
        .form-group input::placeholder{color:#475569}
        .password-wrapper{position:relative}
        .password-wrapper input{padding-right:45px}
        .toggle-password{position:absolute;right:14px;top:50%;transform:translateY(-50%);background:none;border:none;color:var(--text2);cursor:pointer;font-size:.9rem}
        .toggle-password:hover{color:var(--text)}
        
        .btn{display:inline-flex;align-items:center;gap:8px;padding:14px 24px;border-radius:12px;font-weight:600;font-size:.9rem;cursor:pointer;border:none;transition:all .3s;width:100%;justify-content:center}
        .btn-primary{background:var(--gradient);color:#fff;background-size:200% 200%;animation:gradientShift 4s ease infinite}
        .btn-primary:hover{transform:translateY(-2px);box-shadow:0 10px 30px rgba(99,102,241,.3)}
        .btn-primary:disabled{opacity:.5;cursor:not-allowed;animation:none}
        .btn-outline{background:transparent;color:var(--text);border:1px solid var(--border);margin-top:10px}
        .btn-outline:hover{border-color:var(--accent)}
        
        .alert{padding:12px 16px;border-radius:10px;margin-bottom:16px;font-size:.82rem;display:none;text-align:center}
        .alert-error{background:rgba(239,68,68,.1);color:var(--red);border:1px solid rgba(239,68,68,.3)}.alert-success{background:rgba(16,185,129,.1);color:var(--green);border:1px solid rgba(16,185,129,.3)}.alert.show{display:block}
        
        .links{margin-top:20px;display:flex;flex-direction:column;gap:8px}
        .links a{color:var(--text2);text-decoration:none;font-size:.82rem;transition:color .2s}
        .links a:hover{color:var(--accent)}
        .links .divider{width:40px;height:1px;background:var(--border);margin:4px auto}
        .links .small-link{font-size:.72rem;color:#475569}
        .links .small-link:hover{color:var(--text2)}
        
        .forgot-link{display:block;text-align:right;margin-top:-8px;margin-bottom:16px;font-size:.75rem;color:var(--accent);text-decoration:none;cursor:pointer}
        .forgot-link:hover{text-decoration:underline}
        
        /* Forgot Password Modal */
        .modal-overlay{display:none;position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.7);z-index:200;align-items:center;justify-content:center;padding:20px}
        .modal-overlay.show{display:flex}
        .modal{background:var(--surface);border:1px solid var(--border);border-radius:18px;padding:28px 22px;max-width:400px;width:100%;text-align:center;position:relative}
        .modal h3{font-size:1.1rem;margin-bottom:16px;color:var(--text)}
        .modal .close-btn{position:absolute;top:12px;right:12px;background:none;border:none;color:var(--text2);font-size:1.1rem;cursor:pointer}
    </style>
</head>
<body>

<div class="login-wrapper">
    <div class="login-card" id="loginCard">
        <div class="icon">🎓</div>
        <h2>Welcome Back!</h2>
        <p>Login to continue your exam preparation</p>
        
        <div class="alert alert-error" id="loginError"></div>
        <div class="alert alert-success" id="loginSuccess"></div>
        
        <div class="form-group">
            <label>Username</label>
            <input type="text" id="username" placeholder="Enter your username" autocomplete="username">
        </div>
        <div class="form-group">
            <label>Password</label>
            <div class="password-wrapper">
                <input type="password" id="password" placeholder="Enter your password" autocomplete="current-password">
                <button type="button" class="toggle-password" onclick="togglePassword()">
                    <i class="fas fa-eye" id="toggleIcon"></i>
                </button>
            </div>
        </div>
        <a class="forgot-link" onclick="openForgotPassword()">Forgot Password?</a>
        
        <button class="btn btn-primary" id="loginBtn" onclick="login()">
            <i class="fas fa-sign-in-alt"></i> Login
        </button>
        
        <div class="links">
            <a href="/register">Don't have an account? <strong>Register here</strong> →</a>
            <div class="divider"></div>
           
            <a href="/" class="small-link">← Back to Home</a>
        </div>
    </div>
</div>

<!-- FORGOT PASSWORD MODAL -->
<div class="modal-overlay" id="forgotModal">
    <div class="modal">
        <h3>🔑 Forgot Password</h3>
        <p style="color:var(--text2);font-size:.8rem;margin-bottom:16px">Enter your username and security details to reset your password.</p>
        <div class="alert alert-error" id="forgotError"></div>
        <div class="alert alert-success" id="forgotSuccess"></div>
        <div class="form-group"><label>Username</label><input type="text" id="forgotUsername" placeholder="Your username"></div>
        <div class="form-group"><label>Security Question</label><input type="text" id="forgotQuestion" placeholder="What is your security question?"></div>
        <div class="form-group"><label>Security Answer</label><input type="text" id="forgotAnswer" placeholder="Your answer"></div>
        <button class="btn btn-primary" id="verifyBtn" onclick="verifyIdentity()"><i class="fas fa-check"></i> Verify Identity</button>
        <div id="resetSection" style="display:none;margin-top:16px">
            <div class="form-group"><label>New Password</label><input type="password" id="newPassword" placeholder="Min 8 characters"></div>
            <button class="btn btn-primary" onclick="resetPassword()"><i class="fas fa-save"></i> Reset Password</button>
        </div>
        <button class="btn btn-outline" onclick="closeForgotModal()">Cancel</button>
    </div>
</div>

<script>
    const API = 'https://oau-exam-api.onrender.com/api';
    
    // Get device info function
    function getDeviceInfo() {
        return {
            deviceId: localStorage.getItem('deviceId') || (() => {
                const id = 'dev_' + Date.now() + '_' + Math.random().toString(36).substring(2, 15);
                localStorage.setItem('deviceId', id);
                return id;
            })(),
            deviceName: navigator.platform || 'Unknown Device',
            browser: (navigator.userAgent.split(' ').slice(-2).join(' ')) || 'Unknown Browser'
        };
    }
    
    // If already logged in, redirect to dashboard
    const token = localStorage.getItem('oau_token');
    if (token) {
        // Verify token is still valid
        fetch(API + '/auth/me', { headers: { 'Authorization': 'Bearer ' + token } })
            .then(r => r.json())
            .then(d => {
                if (d.success) window.location.href = '/app';
                else localStorage.removeItem('oau_token');
            })
            .catch(() => localStorage.removeItem('oau_token'));
    }

    // ==================== LOGIN ====================
    async function login() {
        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value.trim();
        
        if (!username) { showLoginError('Please enter your username'); return; }
        if (!password) { showLoginError('Please enter your password'); return; }
        
        const btn = document.getElementById('loginBtn');
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Logging in...';
        btn.disabled = true;
        document.getElementById('loginError').classList.remove('show');
        
        try {
            const response = await fetch(API + '/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    username: username,
                    password: password,
                    deviceInfo: getDeviceInfo()
                })
            });
            const d = await response.json();
            
            if (response.ok && d.success) {
                // Store token and user data
                localStorage.setItem('oau_token', d.token);
                localStorage.setItem('oau_user', JSON.stringify(d.user));
                
                document.getElementById('loginSuccess').textContent = '✅ Login successful! Redirecting...';
                document.getElementById('loginSuccess').classList.add('show');
                
                setTimeout(() => {
                    window.location.href = '/app';
                }, 500);
            } else {
                showLoginError(d.error || 'Invalid username or password');
                btn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Login';
                btn.disabled = false;
            }
        } catch(e) {
            showLoginError('Connection error. Check your internet and try again.');
            btn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Login';
            btn.disabled = false;
        }
    }

    function showLoginError(msg) {
        document.getElementById('loginError').textContent = '❌ ' + msg;
        document.getElementById('loginError').classList.add('show');
        document.getElementById('loginSuccess').classList.remove('show');
    }

    function togglePassword() {
        const input = document.getElementById('password');
        const icon = document.getElementById('toggleIcon');
        if (input.type === 'password') {
            input.type = 'text';
            icon.className = 'fas fa-eye-slash';
        } else {
            input.type = 'password';
            icon.className = 'fas fa-eye';
        }
    }

    // Enter key to login
    document.getElementById('password').addEventListener('keydown', function(e) {
        if (e.key === 'Enter') login();
    });
    document.getElementById('username').addEventListener('keydown', function(e) {
        if (e.key === 'Enter') document.getElementById('password').focus();
    });

    // ==================== FORGOT PASSWORD ====================
    let verifiedUserId = '';

    function openForgotPassword() {
        document.getElementById('forgotModal').classList.add('show');
        document.getElementById('forgotError').classList.remove('show');
        document.getElementById('forgotSuccess').classList.remove('show');
        document.getElementById('resetSection').style.display = 'none';
        document.getElementById('forgotUsername').value = '';
        document.getElementById('forgotQuestion').value = '';
        document.getElementById('forgotAnswer').value = '';
        document.getElementById('newPassword').value = '';
        verifiedUserId = '';
    }

    function closeForgotModal() {
        document.getElementById('forgotModal').classList.remove('show');
    }

    async function verifyIdentity() {
        const username = document.getElementById('forgotUsername').value.trim();
        const question = document.getElementById('forgotQuestion').value.trim();
        const answer = document.getElementById('forgotAnswer').value.trim();
        
        if (!username || !question || !answer) {
            document.getElementById('forgotError').textContent = '❌ Please fill all fields';
            document.getElementById('forgotError').classList.add('show');
            return;
        }
        
        const btn = document.getElementById('verifyBtn');
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Verifying...';
        btn.disabled = true;
        
        try {
            const r = await fetch(API + '/auth/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, securityQuestion: question, securityAnswer: answer })
            });
            const d = await r.json();
            
            if (r.ok && d.success) {
                verifiedUserId = d.userId;
                document.getElementById('forgotSuccess').textContent = '✅ Identity verified! Enter new password.';
                document.getElementById('forgotSuccess').classList.add('show');
                document.getElementById('forgotError').classList.remove('show');
                document.getElementById('resetSection').style.display = 'block';
            } else {
                document.getElementById('forgotError').textContent = '❌ ' + (d.error || 'Verification failed');
                document.getElementById('forgotError').classList.add('show');
            }
        } catch(e) {
            document.getElementById('forgotError').textContent = '❌ Connection error';
            document.getElementById('forgotError').classList.add('show');
        } finally {
            btn.innerHTML = '<i class="fas fa-check"></i> Verify Identity';
            btn.disabled = false;
        }
    }

    async function resetPassword() {
        const newPassword = document.getElementById('newPassword').value.trim();
        if (!newPassword || newPassword.length < 8) {
            document.getElementById('forgotError').textContent = '❌ Password must be at least 8 characters';
            document.getElementById('forgotError').classList.add('show');
            return;
        }
        
        try {
            const r = await fetch(API + '/auth/reset-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    username: document.getElementById('forgotUsername').value.trim(),
                    securityQuestion: document.getElementById('forgotQuestion').value.trim(),
                    securityAnswer: document.getElementById('forgotAnswer').value.trim(),
                    newPassword
                })
            });
            const d = await r.json();
            
            if (r.ok && d.success) {
                document.getElementById('forgotSuccess').textContent = '✅ Password reset! You can now login.';
                document.getElementById('forgotSuccess').classList.add('show');
                document.getElementById('resetSection').style.display = 'none';
                setTimeout(() => {
                    closeForgotModal();
                    document.getElementById('username').value = document.getElementById('forgotUsername').value.trim();
                    document.getElementById('password').focus();
                }, 1500);
            } else {
                document.getElementById('forgotError').textContent = '❌ ' + (d.error || 'Reset failed');
                document.getElementById('forgotError').classList.add('show');
            }
        } catch(e) {
            document.getElementById('forgotError').textContent = '❌ Connection error';
            document.getElementById('forgotError').classList.add('show');
        }
    }

    // Close modal on overlay click
    document.getElementById('forgotModal').addEventListener('click', function(e) {
        if (e.target === this) closeForgotModal();
    });

    // Make functions global for onclick handlers
    window.login = login;
    window.togglePassword = togglePassword;
    window.openForgotPassword = openForgotPassword;
    window.closeForgotModal = closeForgotModal;
    window.verifyIdentity = verifyIdentity;
    window.resetPassword = resetPassword;
</script>
</body>
</html>
