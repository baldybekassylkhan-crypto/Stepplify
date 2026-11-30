import express from 'express';
import multer from 'multer';

import { registerUser, loginUser, getUserProfile, updateAvatar, updateProfile, updateUserRole } from '../controllers/authController.js';
import { createArticle, getAllArticles, getRecentArticles, incrementViews, getArticleById, rateArticle, replyToReview, updateArticle, deleteArticle, deleteReview, deleteReply, editReply, updateVerificationScore, updateImageOriginality } from '../controllers/articleController.js';
import { toggleFavorite, getUserFavorites } from '../controllers/favoriteController.js';
import { addPoints, getMonthlyTop, getSchoolLeaderboard, getWinnersList } from '../controllers/gamificationController.js';
import { searchUsers, sendFriendRequest, respondToFriendRequest, removeFriendship, listFriends, getPublicUserProfile } from '../controllers/friendController.js';
import { aiEditDraft, summarizeArticle } from '../controllers/aiController.js';
import { getArticlePodcastAudio, getPresetVoices } from '../controllers/podcastController.js';
import { generateTravelRoute, calculateTripCost } from '../controllers/travelController.js';
import { sendSupportMessage, telegramWebhook } from '../controllers/supportController.js';
import { createReport, getReports, updateReportStatus, getPendingReportsCount } from '../controllers/reportController.js';
import { authenticateToken, optionalAuth, requireAdmin } from '../middleware/authMiddleware.js';
import { isAllowedImage } from '../storage.js';

const router = express.Router();

// Uploads stay in memory; storage.js decides where the final file goes.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (isAllowedImage(file.mimetype)) {
      cb(null, true);
    } else {
      const err = new Error('Разрешены только изображения: JPG, PNG, WebP, GIF, AVIF, HEIC.');
      err.isUploadError = true;
      cb(err);
    }
  },
});

router.post('/auth/register', registerUser);
router.post('/auth/login', loginUser);
router.get('/users/profile', authenticateToken, getUserProfile);
router.get('/users/by-id/:id', optionalAuth, getPublicUserProfile);
router.put('/users/profile', authenticateToken, updateProfile);
router.post('/users/avatar', authenticateToken, upload.single('avatar'), updateAvatar);
router.get('/users/search', authenticateToken, searchUsers);
router.put('/users/:id/role', authenticateToken, updateUserRole);

router.post('/articles', authenticateToken, upload.array('images', 3), createArticle);
router.get('/articles', getAllArticles);
router.get('/articles/recent', getRecentArticles);
router.post('/articles/:id/view', incrementViews);
router.post('/articles/:id/rate', authenticateToken, rateArticle);
router.post('/articles/:id/reviews/:reviewId/reply', authenticateToken, replyToReview);
router.delete('/articles/:id/rate', authenticateToken, deleteReview);
router.delete('/articles/:id/replies/:replyId', authenticateToken, deleteReply);
router.put('/articles/:id/replies/:replyId', authenticateToken, editReply);
router.put('/articles/:id/verification', authenticateToken, updateVerificationScore);
router.put('/articles/:id/image-originality', authenticateToken, updateImageOriginality);
router.post('/articles/:id/favorite', authenticateToken, toggleFavorite);
router.get('/favorites', authenticateToken, getUserFavorites);
router.put('/articles/:id', authenticateToken, upload.array('images', 3), updateArticle);
router.delete('/articles/:id', authenticateToken, deleteArticle);
router.get('/articles/:id', optionalAuth, getArticleById);
router.post('/articles/:id/summary', optionalAuth, summarizeArticle);
router.get('/articles/:id/summary', optionalAuth, summarizeArticle);
router.get('/articles/:id/podcast', optionalAuth, getArticlePodcastAudio);
router.get('/articles/:id/audio', optionalAuth, getArticlePodcastAudio);
router.get('/podcast/voices', getPresetVoices);

router.post('/users/:userId/points', authenticateToken, requireAdmin, addPoints);
router.get('/leaderboard/monthly', getMonthlyTop);
router.get('/leaderboard/schools', getSchoolLeaderboard);
router.get('/winners', getWinnersList);

router.get('/friends', authenticateToken, listFriends);
router.post('/friends/request/:userId', authenticateToken, sendFriendRequest);
router.post('/friends/:friendshipId/respond', authenticateToken, respondToFriendRequest);
router.delete('/friends/:userId', authenticateToken, removeFriendship);

router.post('/ai/edit-draft', authenticateToken, aiEditDraft);
router.post('/support', optionalAuth, sendSupportMessage);
router.post('/telegram/webhook', telegramWebhook);
router.post('/travel/route', generateTravelRoute);
router.post('/travel/cost', calculateTripCost);

// Reports
router.post('/reports', authenticateToken, createReport);
router.get('/reports/count', authenticateToken, getPendingReportsCount);
router.get('/reports', authenticateToken, getReports);
router.put('/reports/:id', authenticateToken, updateReportStatus);

export default router;
