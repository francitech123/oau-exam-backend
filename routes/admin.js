// API Configuration
const API_BASE = 'https://oau-exam-api.onrender.com/api';
let authToken = localStorage.getItem('oau_token');

// ========== AUTHENTICATION - Password verified on backend ==========
async function checkPassword() {
    const password = document.getElementById('adminPassword').value;
    
    if (!password) {
        showLoginError('Please enter password');
        return;
    }
    
    // Show loading state
    document.getElementById('loginLoading').style.display = 'block';
    document.getElementById('loginError').style.display = 'none';
    
    try {
        // Verify password with backend (stored in Render environment variables)
        const response = await fetch(`${API_BASE}/admin/verify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password })
        });
        
        const data = await response.json();
        
        if (data.success) {
            // Password correct - store session
            sessionStorage.setItem('admin_verified', 'true');
            document.getElementById('loginGate').style.display = 'none';
            document.getElementById('mainDashboard').style.display = 'block';
            initDashboard();
        } else {
            showLoginError('❌ Incorrect password');
        }
    } catch (error) {
        console.error('Verification error:', error);
        showLoginError('❌ Verification failed. Please try again.');
    } finally {
        document.getElementById('loginLoading').style.display = 'none';
    }
}

function showLoginError(message) {
    const errorEl = document.getElementById('loginError');
    errorEl.textContent = message;
    errorEl.style.display = 'block';
    document.getElementById('adminPassword').value = '';
}

function logout() {
    sessionStorage.removeItem('admin_verified');
    location.reload();
}

// Check if already logged in
if (sessionStorage.getItem('admin_verified') === 'true') {
    document.getElementById('loginGate').style.display = 'none';
    document.getElementById('mainDashboard').style.display = 'block';
    initDashboard();
}

// ========== UTILITIES ==========
function showSuccess(message) {
    const alert = document.getElementById('successAlert');
    alert.querySelector('span').textContent = message;
    alert.classList.add('show');
    setTimeout(() => alert.classList.remove('show'), 3000);
}

function showError(message) {
    const alert = document.getElementById('errorAlert');
    alert.querySelector('span').textContent = message;
    alert.classList.add('show');
    setTimeout(() => alert.classList.remove('show'), 3000);
}

async function apiCall(endpoint, options = {}) {
    try {
        const response = await fetch(`${API_BASE}${endpoint}`, {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`,
                ...options.headers
            }
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Request failed');
        return data;
    } catch (error) {
        console.error('API Error:', error);
        throw error;
    }
}

// ========== DASHBOARD INIT ==========
async function initDashboard() {
    if (!authToken) {
        window.location.href = '/login';
        return;
    }
    await loadStats();
    await loadCourses();
    
    document.getElementById('newMessages').innerText = '5';
    document.getElementById('newNotifs').innerText = '2';
    document.getElementById('orderStats').innerHTML = '78 Orders • 32 shipped';
    document.getElementById('userIncrease').innerHTML = '24,635 users increased from last month';
}

async function loadStats() {
    try {
        const stats = await apiCall('/admin/stats');
        document.getElementById('totalUsers').innerHTML = formatNumber(stats.totalUsers || 0);
        document.getElementById('totalCourses').innerHTML = stats.totalCourses || 0;
        document.getElementById('newClients').innerHTML = formatNumber(Math.floor((stats.totalUsers || 0) * 0.08));
        document.getElementById('activeUsers').innerHTML = formatNumber(Math.floor((stats.totalUsers || 0) * 0.65));
        document.getElementById('subscriptions').innerHTML = formatNumber(Math.floor((stats.totalUsers || 0) * 0.45));
        
        const dashboard = await apiCall('/admin/dashboard');
        document.getElementById('readyCourses').innerHTML = dashboard.coursesReady || 0;
        document.getElementById('notReadyCourses').innerHTML = dashboard.totalNotReady || 0;
    } catch (error) {
        console.error('Stats error:', error);
        setDefaultStats();
    }
}

function formatNumber(num) {
    if (num >= 1000) return (num / 1000).toFixed(1) + 'k';
    return num.toString();
}

function setDefaultStats() {
    document.getElementById('totalUsers').innerHTML = '24.6k';
    document.getElementById('totalCourses').innerHTML = '72';
    document.getElementById('readyCourses').innerHTML = '45';
    document.getElementById('notReadyCourses').innerHTML = '27';
    document.getElementById('newClients').innerHTML = '1.9k';
    document.getElementById('activeUsers').innerHTML = '16.0k';
    document.getElementById('subscriptions').innerHTML = '2.9k';
}

// ========== TAB NAVIGATION ==========
function switchTab(tabName) {
    document.querySelectorAll('.tab').forEach(tab => tab.classList.remove('active'));
    event.target.closest('.tab').classList.add('active');
    
    const tabs = ['questions', 'question-bank', 'courses', 'settings', 'users', 'notifications'];
    tabs.forEach(tab => {
        document.getElementById(`tab-${tab}`).style.display = 'none';
    });
    
    document.getElementById(`tab-${tabName}`).style.display = 'block';
    
    if (tabName === 'users') loadUsers();
    if (tabName === 'courses') loadCourses();
    if (tabName === 'settings') loadSettingsDropdown();
}

// ========== COURSE MANAGEMENT ==========
async function loadCourses() {
    try {
        const data = await apiCall('/admin/courses');
        const courses = data.courses || [];
        const container = document.getElementById('coursesList');
        
        if (!courses.length) {
            container.innerHTML = '<div class="data-item">No courses found. Click "Seed All 72 Courses" to get started.</div>';
            return;
        }
        
        container.innerHTML = courses.map(course => `
            <div class="data-item">
                <div>
                    <strong>${course.code}</strong> - ${course.name}
                    <div style="font-size: 12px; color: #666; margin-top: 4px;">
                        ${course.questionCounts?.test || 0} questions available
                    </div>
                </div>
                <button class="btn btn-danger" onclick="deleteCourse('${course.code}')">
                    <i class="fas fa-trash"></i> Delete
                </button>
            </div>
        `).join('');
        
        loadSettingsDropdown();
    } catch (error) {
        showError('Failed to load courses: ' + error.message);
    }
}

async function addCourse() {
    const code = document.getElementById('courseCode').value.trim().toUpperCase();
    const name = document.getElementById('courseName').value.trim();
    
    if (!code || !name) {
        showError('Please enter both course code and name');
        return;
    }
    
    try {
        await apiCall('/admin/courses', {
            method: 'POST',
            body: JSON.stringify({
                code, name,
                faculties: ['General Studies'],
                semester: 'first',
                level: '100',
                mode: 'both',
                allowCalculator: false,
                testNumberOfQuestions: 20,
                testTimeLimit: 15,
                examNumberOfQuestions: 40,
                examTimeLimit: 30
            })
        });
        showSuccess(`Course ${code} added successfully!`);
        document.getElementById('courseCode').value = '';
        document.getElementById('courseName').value = '';
        loadCourses();
        loadStats();
    } catch (error) {
        showError(error.message);
    }
}

async function deleteCourse(code) {
    if (!confirm(`Delete course ${code} and all its questions? This cannot be undone!`)) return;
    try {
        await apiCall(`/admin/courses/${code}`, { method: 'DELETE' });
        showSuccess(`Course ${code} deleted`);
        loadCourses();
        loadStats();
    } catch (error) {
        showError(error.message);
    }
}

async function seedCourses() {
    if (!confirm('This will add all 72 OAU courses. Continue?')) return;
    try {
        await apiCall('/admin/seed-courses', { method: 'POST' });
        showSuccess('All 72 courses seeded successfully!');
        loadCourses();
        loadStats();
    } catch (error) {
        showError('Seed failed: ' + error.message);
    }
}

// ========== QUESTION MANAGEMENT ==========
async function addQuestion() {
    const courseCode = document.getElementById('qCourse').value.trim().toUpperCase();
    const text = document.getElementById('qText').value.trim();
    const options = [
        document.getElementById('qOptA').value.trim(),
        document.getElementById('qOptB').value.trim(),
        document.getElementById('qOptC').value.trim(),
        document.getElementById('qOptD').value.trim()
    ];
    const correctOption = parseInt(document.getElementById('qCorrect').value);
    const mode = document.getElementById('qMode').value;
    const hint = document.getElementById('qHint').value;
    
    if (!courseCode || !text || options.some(opt => !opt)) {
        showError('Please fill all required fields');
        return;
    }
    
    try {
        await apiCall('/admin/questions', {
            method: 'POST',
            body: JSON.stringify({ courseCode, text, options, correctOption, mode, hint })
        });
        showSuccess('Question added successfully!');
        
        document.getElementById('qText').value = '';
        document.getElementById('qOptA').value = '';
        document.getElementById('qOptB').value = '';
        document.getElementById('qOptC').value = '';
        document.getElementById('qOptD').value = '';
        document.getElementById('qHint').value = '';
        
        loadStats();
    } catch (error) {
        showError(error.message);
    }
}

async function viewQuestions() {
    const courseCode = document.getElementById('viewCourse').value.trim().toUpperCase();
    if (!courseCode) {
        showError('Enter course code');
        return;
    }
    
    try {
        const data = await apiCall(`/admin/question-bank/${courseCode}`);
        const questions = data.questions || [];
        const container = document.getElementById('questionsList');
        
        if (!questions.length) {
            container.innerHTML = '<div class="data-item">No questions found for this course</div>';
            return;
        }
        
        container.innerHTML = questions.map((q, idx) => `
            <div class="data-item">
                <div style="flex: 1;">
                    <strong>Q${idx + 1}:</strong> ${q.text.substring(0, 150)}${q.text.length > 150 ? '...' : ''}
                    <div style="font-size: 12px; color: #666; margin-top: 5px;">
                        Mode: ${q.mode} | Correct: ${String.fromCharCode(65 + q.correctOption)}
                    </div>
                </div>
                <button class="btn btn-danger" onclick="deleteQuestion('${q._id}')">
                    <i class="fas fa-trash"></i> Delete
                </button>
            </div>
        `).join('');
    } catch (error) {
        showError('Failed to load questions: ' + error.message);
    }
}

async function deleteQuestion(id) {
    if (!confirm('Delete this question permanently?')) return;
    try {
        await apiCall(`/admin/questions/${id}`, { method: 'DELETE' });
        showSuccess('Question deleted');
        viewQuestions();
        loadStats();
    } catch (error) {
        showError(error.message);
    }
}

async function loadQuestionBank() {
    const courseCode = document.getElementById('bankCourse').value.trim().toUpperCase();
    if (!courseCode) {
        showError('Enter course code');
        return;
    }
    
    try {
        const data = await apiCall(`/admin/question-bank/${courseCode}`);
        const questions = data.questions || [];
        const container = document.getElementById('bankList');
        
        if (!questions.length) {
            container.innerHTML = '<div class="data-item">No questions in bank</div>';
            return;
        }
        
        container.innerHTML = `
            <div style="background: #f0fdf4; padding: 12px; border-radius: 12px; margin-bottom: 16px;">
                <strong>Total Questions:</strong> ${questions.length}
            </div>
            ${questions.map((q, idx) => `
                <div class="data-item">
                    <div>
                        <strong>#${idx + 1}</strong> - ${q.text.substring(0, 120)}${q.text.length > 120 ? '...' : ''}
                        <div style="font-size: 11px; color: #666; margin-top: 4px;">
                            <i class="fas fa-tag"></i> ${q.mode} | 
                            <i class="fas fa-check"></i> Answer: ${String.fromCharCode(65 + q.correctOption)}
                        </div>
                    </div>
                </div>
            `).join('')}
        `;
    } catch (error) {
        showError('Failed to load bank: ' + error.message);
    }
}

// ========== USER MANAGEMENT ==========
async function loadUsers() {
    try {
        const data = await apiCall('/admin/users');
        const users = data.users || [];
        const container = document.getElementById('usersList');
        
        if (!users.length) {
            container.innerHTML = '<div class="data-item">No users found</div>';
            return;
        }
        
        container.innerHTML = users.map(user => `
            <div class="data-item">
                <div>
                    <strong>${user.fullName || user.username}</strong>
                    <div style="font-size: 12px; color: #666; margin-top: 4px;">
                        ${user.email || 'No email'} | Level: ${user.level || 'N/A'} | Score: ${user.averageScore || 0}%
                    </div>
                </div>
                <div>
                    <span style="background: ${user.isAdmin ? '#eef2ff' : '#f0f0f0'}; padding: 4px 12px; border-radius: 20px; font-size: 12px;">
                        ${user.isAdmin ? 'Admin' : 'User'}
                    </span>
                    ${!user.isAdmin ? `<button class="btn btn-danger" style="margin-left: 8px;" onclick="deleteUser('${user._id}')">
                        <i class="fas fa-trash"></i>
                    </button>` : ''}
                </div>
            </div>
        `).join('');
    } catch (error) {
        showError('Failed to load users: ' + error.message);
    }
}

async function deleteUser(id) {
    if (!confirm('Delete this user permanently?')) return;
    try {
        await apiCall(`/admin/users/${id}`, { method: 'DELETE' });
        showSuccess('User deleted');
        loadUsers();
        loadStats();
    } catch (error) {
        showError(error.message);
    }
}

// ========== NOTIFICATIONS ==========
async function sendTestNotification() {
    const title = document.getElementById('notifTitle').value;
    const message = document.getElementById('notifMessage').value;
    
    try {
        await apiCall('/admin/notifications/test', {
            method: 'POST',
            body: JSON.stringify({ title, message })
        });
        showSuccess('Test notification sent to you!');
    } catch (error) {
        showError('Failed to send: ' + error.message);
    }
}

async function sendGlobalNotification() {
    const title = document.getElementById('notifTitle').value;
    const message = document.getElementById('notifMessage').value;
    
    if (!confirm(`Send "${title}" to ALL users?`)) return;
    
    try {
        const result = await apiCall('/admin/notifications/global', {
            method: 'POST',
            body: JSON.stringify({ title, message })
        });
        showSuccess(`Notification sent to ${result.recipientCount || 'all'} users!`);
    } catch (error) {
        showError('Failed to send: ' + error.message);
    }
}

// ========== SETTINGS ==========
function loadSettingsDropdown() {
    const select = document.getElementById('settingsCourseSelect');
    if (!select) return;
    
    apiCall('/admin/courses').then(data => {
        const courses = data.courses || [];
        select.innerHTML = '<option value="">Select a course</option>' + 
            courses.map(c => `<option value="${c.code}">${c.code} - ${c.name}</option>`).join('');
    }).catch(() => {});
}

function saveSettings() {
    const courseCode = document.getElementById('settingsCourseSelect').value;
    if (!courseCode) {
        showError('Select a course first');
        return;
    }
    showSuccess(`Settings for ${courseCode} will be available in the next update`);
}
