const router = require('express').Router();
const { live, liveScorecard, cskFocus, list, getOne, create, update, remove } = require('../controllers/cricketController');

router.get('/live', live);
router.get('/live/:matchId/scorecard', liveScorecard);
router.get('/csk', cskFocus);
router.get('/', list);
router.get('/:id', getOne);
router.post('/', create);
router.patch('/:id', update);
router.delete('/:id', remove);

module.exports = router;
