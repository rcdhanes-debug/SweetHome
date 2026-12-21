const router = require('express').Router();
const { list, create, update, close, approve, reject, reopen, remove } = require('../controllers/redeemController');
const { requireAuth, requireAdmin } = require('../middleware/auth');

router.get('/', list);

router.post('/', create);
router.patch('/:id', requireAuth, requireAdmin, update);
router.patch('/:id/close', close);
router.patch('/:id/approve', requireAuth, requireAdmin, approve);
router.patch('/:id/reject', requireAuth, requireAdmin, reject);
router.patch('/:id/reopen', requireAuth, requireAdmin, reopen);
router.delete('/:id', requireAuth, requireAdmin, remove);

module.exports = router;
