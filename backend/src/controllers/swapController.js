import {getScheduleData} from '../services/swapService.js';

export async function getSwapSchedule(req, res, next) {
  try {
    const studentId = req.user._id; // Extracted from auth middleware
    
    const scheduleData = await getScheduleData(studentId);

    res.status(200).json({
      success: true,
      data: scheduleData
    });
  } catch (error) {
    next(error);
  }
}