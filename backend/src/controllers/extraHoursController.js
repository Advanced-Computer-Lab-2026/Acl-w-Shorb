import { requestOptions, previewRequest, submitRequest, decideRequest, withdrawRequest } from '../services/extraHoursService.js';
import { listExtraHours, getExtraHours } from '../services/extraHoursQueryService.js';

const noStore = (res) => res.set('Cache-Control', 'no-store');
export const options = async (req, res) => { noStore(res); res.json(await requestOptions(req.user, req.params.studentId)); };
export const preview = async (req, res) => { noStore(res); res.json(await previewRequest(req.user, req.body || {})); };
export const create = async (req, res) => { noStore(res); res.status(201).json(await submitRequest(req.user, req.body || {})); };
export const list = async (req, res) => { noStore(res); res.json(await listExtraHours(req.user, req.query)); };
export const detail = async (req, res) => { noStore(res); res.json(await getExtraHours(req.user, req.params.id)); };
export const decide = async (req, res) => { noStore(res); res.json(await decideRequest(req.user, req.params.id, req.body || {})); };
export const withdraw = async (req, res) => { noStore(res); res.json(await withdrawRequest(req.user, req.params.id)); };
