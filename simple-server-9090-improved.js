const http = require('http');
const fs = require('fs');
const path = require('path');

const port = 9090;

// 对话数据（初始为空，由客户接入后动态添加）
let conversations = [];

let agentStatus = "online";

// 处理请求
const server = http.createServer((req, res) => {
    // 处理CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    
    // 处理OPTIONS请求
    if (req.method === 'OPTIONS') {
        res.statusCode = 200;
        res.end();
        return;
    }
    
    // 处理API请求
    if (req.url.startsWith('/api/')) {
        handleApiRequest(req, res);
    } else {
        // 处理静态文件
        handleStaticFile(req, res);
    }
});

// 处理API请求
function handleApiRequest(req, res) {
    const urlParts = req.url.split('/');
    const endpoint = urlParts[2];
    
    res.setHeader('Content-Type', 'application/json');
    
    switch (endpoint) {
        case 'conversations':
            if (req.method === 'GET') {
                if (urlParts.length === 4) {
                    // 获取单个聊天
                    const id = parseInt(urlParts[3]);
                    const conversation = conversations.find(c => c.id === id);
                    if (conversation) {
                        res.statusCode = 200;
                        res.end(JSON.stringify(conversation));
                    } else {
                        res.statusCode = 404;
                        res.end(JSON.stringify({ error: "Conversation not found" }));
                    }
                } else {
                    // 获取所有聊天
                    res.statusCode = 200;
                    res.end(JSON.stringify(conversations));
                }
            } else if (req.method === 'POST') {
                // 创建新聊天
                let body = '';
                req.on('data', chunk => { body += chunk.toString(); });
                req.on('end', () => {
                    const data = JSON.parse(body);
                    const now = new Date();
                    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
                    const newConversation = {
                        id: Date.now(),
                        customerName: data.customerName,
                        lastMessage: data.initialMessage,
                        timestamp: time,
                        transferFromAI: data.transferFromAI || false,
                        messages: [{ sender: "customer", content: data.initialMessage, time }]
                    };
                    conversations.unshift(newConversation);
                    res.statusCode = 200;
                    res.end(JSON.stringify({ success: true, conversation: newConversation }));
                });
            } else if (req.method === 'DELETE') {
                // 删除对话
                const id = parseInt(urlParts[3]);
                const before = conversations.length;
                conversations = conversations.filter(c => c.id !== id);
                res.statusCode = 200;
                res.end(JSON.stringify({ success: conversations.length < before }));
            }
            break;
            
        case 'reply':
            // GET /api/reply/:id — 长轮询，等待客服回复（最多60秒）
            if (req.method === 'GET' && urlParts[3]) {
                const id = parseInt(urlParts[3]);
                const conv = conversations.find(c => c.id === id);
                if (!conv) {
                    res.statusCode = 200;
                    res.end(JSON.stringify({ replied: false, error: 'Conversation not found' }));
                    break;
                }
                // 检查是否已有回复
                const checkReply = () => {
                    const agentMsgs = conv.messages.filter(m => m.sender === 'agent');
                    if (agentMsgs.length > 0) {
                        const last = agentMsgs[agentMsgs.length - 1];
                        return { replied: true, content: last.content, time: last.time };
                    }
                    return null;
                };
                const existing = checkReply();
                if (existing) {
                    res.statusCode = 200;
                    res.end(JSON.stringify(existing));
                    break;
                }
                // 长轮询：每秒检查一次，最多等60秒
                let waited = 0;
                const timer = setInterval(() => {
                    waited++;
                    const result = checkReply();
                    if (result) {
                        clearInterval(timer);
                        res.statusCode = 200;
                        res.end(JSON.stringify(result));
                    } else if (waited >= 60) {
                        clearInterval(timer);
                        res.statusCode = 200;
                        res.end(JSON.stringify({ replied: false, timeout: true }));
                    }
                }, 1000);
                // 客户端断开时清理定时器
                req.on('close', () => clearInterval(timer));
            }
            break;

        case 'message':
            // POST /api/message/:id — 客服发送消息，同步到服务器
            if (req.method === 'POST' && urlParts[3]) {
                const id = parseInt(urlParts[3]);
                let body = '';
                req.on('data', chunk => { body += chunk.toString(); });
                req.on('end', () => {
                    const data = JSON.parse(body);
                    const conv = conversations.find(c => c.id === id);
                    if (!conv) {
                        res.statusCode = 404;
                        res.end(JSON.stringify({ error: 'Conversation not found' }));
                        return;
                    }
                    const now = new Date();
                    const time = `${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}`;
                    conv.messages.push({ sender: 'agent', content: data.content, time });
                    conv.lastMessage = data.content;
                    conv.timestamp = time;
                    res.statusCode = 200;
                    res.end(JSON.stringify({ success: true }));
                });
            }
            break;

        case 'agent':
            if (urlParts[3] === 'status') {
                if (req.method === 'GET') {
                    // 获取客服状态
                    res.statusCode = 200;
                    res.end(JSON.stringify({ status: agentStatus }));
                } else if (req.method === 'POST') {
                    // 更新客服状态
                    let body = '';
                    req.on('data', chunk => {
                        body += chunk.toString();
                    });
                    req.on('end', () => {
                        const data = JSON.parse(body);
                        agentStatus = data.status;
                        res.statusCode = 200;
                        res.end(JSON.stringify({ success: true, status: agentStatus }));
                    });
                }
            }
            break;
            
        default:
            res.statusCode = 404;
            res.end(JSON.stringify({ error: "Endpoint not found" }));
    }
}

// 处理静态文件
function handleStaticFile(req, res) {
    let filePath = '.' + req.url;
    if (filePath === './') {
        filePath = './index.html';
    }
    
    const extname = String(path.extname(filePath)).toLowerCase();
    const mimeTypes = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.png': 'image/png',
        '.jpg': 'image/jpg',
        '.gif': 'image/gif',
        '.svg': 'image/svg+xml',
        '.wav': 'audio/wav',
        '.mp4': 'video/mp4',
        '.woff': 'application/font-woff',
        '.ttf': 'application/font-ttf',
        '.eot': 'application/vnd.ms-fontobject',
        '.otf': 'application/font-otf',
        '.wasm': 'application/wasm'
    };
    
    const contentType = mimeTypes[extname] || 'application/octet-stream';
    
    fs.readFile(filePath, (error, content) => {
        if (error) {
            if (error.code == 'ENOENT') {
                res.statusCode = 404;
                res.end('File not found');
            } else {
                res.statusCode = 500;
                res.end('Server error: ' + error.code);
            }
        } else {
            res.statusCode = 200;
            res.setHeader('Content-Type', contentType);
            res.end(content, 'utf-8');
        }
    });
}

// 启动服务器
server.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
    console.log(`Frontend available at http://localhost:${port}/index.html`);
});
