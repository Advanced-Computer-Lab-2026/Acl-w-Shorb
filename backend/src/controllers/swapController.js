import * as swapService from '../services/swapService.js';

export async function getSwapSchedule(req, res, next) {
  try {
    // Only student roles can access this route (enforced by router middleware)
    const studentId = req.user._id; 
    
    const scheduleData = await swapService.getSwapScheduleData(studentId);

    res.status(200).json({
      success: true,
      data: scheduleData
    });
  } catch (error) {
    // Passes any httpError (like 404 No Schedule) straight to the global error handler
    next(error); 
  }
}