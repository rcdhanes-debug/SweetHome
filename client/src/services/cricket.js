import api from './api';

export const getLiveScores = ({ force = false, source = 'auto' } = {}) =>
  api.get('/cricket/live', {
    params: {
      ...(force ? { force: 1 } : {}),
      ...(source && source !== 'auto' ? { source } : {})
    }
  });
export const getLiveScorecard = (matchId) => api.get(`/cricket/live/${matchId}/scorecard`);
export const getCskFocus = (force = false) =>
  api.get('/cricket/csk', { params: force ? { force: 1 } : {} });
export const getMatches = () => api.get('/cricket');
export const getMatch = (id) => api.get(`/cricket/${id}`);
export const createMatch = (payload) => api.post('/cricket', payload);
export const updateMatch = (id, payload) => api.patch(`/cricket/${id}`, payload);
export const deleteMatch = (id) => api.delete(`/cricket/${id}`);
