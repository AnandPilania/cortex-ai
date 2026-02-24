import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const signToken = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

const register = async (req, res, next) => {
    try {
        const { email, password, name, tenantId, role } = req.body;
        const existingUser = await User.findOne({ email });
        if (existingUser) return res.status(400).json({ message: 'Email already registered' });

        const user = await User.create({
            email,
            passwordHash: password,
            name,
            tenantId: tenantId || null,
            role: role || 'user'
        });

        const token = signToken(user._id);
        res.status(201).json({ token, user: { id: user._id, email: user.email, name: user.name, role: user.role, tenantId: user.tenantId } });
    } catch (err) {
        next(err);
    }
};

const login = async (req, res, next) => {
    try {
        // await User.create({
        //     email: 'admin@example.com',
        //     passwordHash: 'password',
        //     name: 'Admin',
        //     tenantId: null,
        //     role: 'platform_admin'
        // });

        const { email, password } = req.body;
        const user = await User.findOne({ email });
        if (!user || !(await user.comparePassword(password))) {
            return res.status(401).json({ message: 'Invalid credentials' });
        }

        const token = signToken(user._id);
        res.json({ token, user: { id: user._id, email: user.email, name: user.name, role: user.role, tenantId: user.tenantId } });
    } catch (err) {
        next(err);
    }
};

const getMe = async (req, res) => {
    res.json({ user: req.user });
};

export { register, login, getMe };
