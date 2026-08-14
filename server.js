import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static('uploads'));

// Database connection
const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER',
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// Multer configuration for image upload
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/');
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|gif/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        
        if (mimetype && extname) {
            return cb(null, true);
        } else {
            cb(new Error('Only image files are allowed'));
        }
    }
});

// Authentication middleware
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    
    if (!token) {
        return res.status(401).json({ error: 'Access token required' });
    }
    
    jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key', (err, user) => {
        if (err) {
            return res.status(403).json({ error: 'Invalid or expired token' });
        }
        req.user = user;
        next();
    });
};

// Routes
app.get('/',(req,res)=>{
    res.send("hi")
})

// Register
app.post('/api/register', async (req, res) => {
    try {
        const { username, email, password } = req.body;
        
        // Check if user exists
        const [existing] = await pool.query('SELECT id FROM users WHERE email = ? OR username = ?', [email, username]);
        if (existing.length > 0) {
            return res.status(400).json({ error: 'User already exists' });
        }
        
        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);
        
        // Create user
        const [result] = await pool.query(
            'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)',
            [username, email, hashedPassword]
        );
        
        // Create token
        const token = jwt.sign({ id: result.insertId, username }, process.env.JWT_SECRET || 'your-secret-key', { expiresIn: '7d' });
        
        res.status(201).json({ token, user: { id: result.insertId, username, email } });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Login
app.post('/api/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        
        const [users] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
        if (users.length === 0) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        
        const user = users[0];
        const validPassword = await bcrypt.compare(password, user.password_hash);
        
        if (!validPassword) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        
        const token = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_SECRET || 'your-secret-key', { expiresIn: '7d' });
        
        res.json({ token, user: { id: user.id, username: user.username, email: user.email } });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get all posts
app.get('/api/posts', async (req, res) => {
    try {
        const [posts] = await pool.query(
            `SELECT p.*, u.username, u.avatar 
             FROM posts p 
             JOIN users u ON p.user_id = u.id 
             ORDER BY p.created_at DESC`
        );
        res.json(posts);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get single post
app.get('/api/posts/:id', async (req, res) => {
    try {
        const [posts] = await pool.query(
            `SELECT p.*, u.username, u.avatar 
             FROM posts p 
             JOIN users u ON p.user_id = u.id 
             WHERE p.id = ?`,
            [req.params.id]
        );
        
        if (posts.length === 0) {
            return res.status(404).json({ error: 'Post not found' });
        }
        
        res.json(posts[0]);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Create post (protected)
app.post('/api/posts', authenticateToken, upload.single('image'), async (req, res) => {
    try {
        const { title, content } = req.body;
        const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
        
        const [result] = await pool.query(
            'INSERT INTO posts (title, content, image_url, user_id) VALUES (?, ?, ?, ?)',
            [title, content, imageUrl, req.user.id]
        );
        
        const [newPost] = await pool.query(
            `SELECT p.*, u.username, u.avatar 
             FROM posts p 
             JOIN users u ON p.user_id = u.id 
             WHERE p.id = ?`,
            [result.insertId]
        );
        
        res.status(201).json(newPost[0]);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Update post (protected)
app.put('/api/posts/:id', authenticateToken, upload.single('image'), async (req, res) => {
    try {
        const { title, content } = req.body;
        const postId = req.params.id;
        
        // Check ownership
        const [posts] = await pool.query('SELECT user_id FROM posts WHERE id = ?', [postId]);
        if (posts.length === 0) {
            return res.status(404).json({ error: 'Post not found' });
        }
        
        if (posts[0].user_id !== req.user.id) {
            return res.status(403).json({ error: 'Unauthorized' });
        }
        
        let imageUrl = null;
        if (req.file) {
            imageUrl = `/uploads/${req.file.filename}`;
            await pool.query(
                'UPDATE posts SET title = ?, content = ?, image_url = ? WHERE id = ?',
                [title, content, imageUrl, postId]
            );
        } else {
            await pool.query(
                'UPDATE posts SET title = ?, content = ? WHERE id = ?',
                [title, content, postId]
            );
        }
        
        const [updatedPost] = await pool.query(
            `SELECT p.*, u.username, u.avatar 
             FROM posts p 
             JOIN users u ON p.user_id = u.id 
             WHERE p.id = ?`,
            [postId]
        );
        
        res.json(updatedPost[0]);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Delete post (protected)
app.delete('/api/posts/:id', authenticateToken, async (req, res) => {
    try {
        const postId = req.params.id;
        
        // Check ownership
        const [posts] = await pool.query('SELECT user_id FROM posts WHERE id = ?', [postId]);
        if (posts.length === 0) {
            return res.status(404).json({ error: 'Post not found' });
        }
        
        if (posts[0].user_id !== req.user.id) {
            return res.status(403).json({ error: 'Unauthorized' });
        }
        
        await pool.query('DELETE FROM posts WHERE id = ?', [postId]);
        
        res.json({ message: 'Post deleted successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Server error' });
    }
});


// =============== COMMENTS ROUTES ===============

// Get comments for a specific post
app.get('/api/posts/:postId/comments', async (req, res) => {
    try {
        const [comments] = await pool.query(
            `SELECT c.*, u.username, u.avatar 
             FROM comments c 
             JOIN users u ON c.user_id = u.id 
             WHERE c.post_id = ? 
             ORDER BY c.created_at DESC`,
            [req.params.postId]
        );
        res.json(comments);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to fetch comments' });
    }
});

// Create a comment (protected)
app.post('/api/posts/:postId/comments', authenticateToken, async (req, res) => {
    try {
        const { content } = req.body;
        const postId = req.params.postId;
        
        if (!content || content.trim().length === 0) {
            return res.status(400).json({ error: 'Comment cannot be empty' });
        }
        
        // Check if post exists
        const [post] = await pool.query('SELECT id FROM posts WHERE id = ?', [postId]);
        if (post.length === 0) {
            return res.status(404).json({ error: 'Post not found' });
        }
        
        const [result] = await pool.query(
            'INSERT INTO comments (content, user_id, post_id) VALUES (?, ?, ?)',
            [content.trim(), req.user.id, postId]
        );
        
        const [newComment] = await pool.query(
            `SELECT c.*, u.username, u.avatar 
             FROM comments c 
             JOIN users u ON c.user_id = u.id 
             WHERE c.id = ?`,
            [result.insertId]
        );
        
        res.status(201).json(newComment[0]);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to create comment' });
    }
});

// Update comment (protected - only comment owner)
app.put('/api/comments/:commentId', authenticateToken, async (req, res) => {
    try {
        const { content } = req.body;
        const commentId = req.params.commentId;
        
        if (!content || content.trim().length === 0) {
            return res.status(400).json({ error: 'Comment cannot be empty' });
        }
        
        // Check ownership
        const [comment] = await pool.query(
            'SELECT user_id FROM comments WHERE id = ?',
            [commentId]
        );
        
        if (comment.length === 0) {
            return res.status(404).json({ error: 'Comment not found' });
        }
        
        if (comment[0].user_id !== req.user.id) {
            return res.status(403).json({ error: 'You can only edit your own comments' });
        }
        
        await pool.query(
            'UPDATE comments SET content = ? WHERE id = ?',
            [content.trim(), commentId]
        );
        
        const [updatedComment] = await pool.query(
            `SELECT c.*, u.username, u.avatar 
             FROM comments c 
             JOIN users u ON c.user_id = u.id 
             WHERE c.id = ?`,
            [commentId]
        );
        
        res.json(updatedComment[0]);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to update comment' });
    }
});

// Delete comment (protected - comment owner or post owner)
app.delete('/api/comments/:commentId', authenticateToken, async (req, res) => {
    try {
        const commentId = req.params.commentId;
        
        // Get comment details to check permissions
        const [comment] = await pool.query(
            `SELECT c.user_id as comment_owner, p.user_id as post_owner 
             FROM comments c 
             JOIN posts p ON c.post_id = p.id 
             WHERE c.id = ?`,
            [commentId]
        );
        
        if (comment.length === 0) {
            return res.status(404).json({ error: 'Comment not found' });
        }
        
        // Allow if user is comment owner OR post owner
        if (comment[0].comment_owner !== req.user.id && comment[0].post_owner !== req.user.id) {
            return res.status(403).json({ error: 'You do not have permission to delete this comment' });
        }
        
        await pool.query('DELETE FROM comments WHERE id = ?', [commentId]);
        
        res.json({ message: 'Comment deleted successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to delete comment' });
    }
});


// Create uploads directory
import fs from 'fs';
if (!fs.existsSync('uploads')) {
    fs.mkdirSync('uploads');
}

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});