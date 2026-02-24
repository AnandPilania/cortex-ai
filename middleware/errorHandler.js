import logger from '../config/logger.js';

export default (err, req, res, next) => {
    logger.error(err.stack);

    if (err.name === 'ValidationError') {
        return res.status(400).json({ message: Object.values(err.errors).map(e => e.message).join(', ') });
    }

    if (err.code === 11000) {
        return res.status(400).json({ message: 'Duplicate field value' });
    }

    res.status(err.status || 500).json({ message: err.message || 'Internal server error' });
};
