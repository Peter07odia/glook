import React, { createContext, useContext, useState, ReactNode, useRef, useCallback, useMemo } from 'react';

interface TryOnResult {
  id: string;
  result_image_url: string;
  result_video_url?: string;
  [key: string]: any;
}

interface BackgroundJob {
  id: string;
  userId: string;
  startTime: number;
  status: 'processing' | 'completed' | 'failed';
  resultId?: string;
  notificationScheduled: boolean;
}

interface TryOnContextType {
  hasClothesForTryOn: boolean;
  selectedClothesCount: number;
  isProcessing: boolean;
  showProfileBadge: boolean;
  profileBadgeCount: number;
  pendingResults: TryOnResult[];
  hasNewResults: boolean;
  backgroundJobs: BackgroundJob[];
  setHasClothesForTryOn: (hasClothes: boolean) => void;
  setSelectedClothesCount: (count: number) => void;
  setIsProcessing: (processing: boolean) => void;
  setShowProfileBadge: (show: boolean) => void;
  setProfileBadgeCount: (count: number) => void;
  addPendingResult: (result: TryOnResult) => void;
  getAndClearPendingResults: () => TryOnResult[];
  markResultsAsRead: () => void;
  startBackgroundProcessing: (jobData: { userId: string; resultId: string }) => string;
  completeBackgroundJob: (jobId: string, result: TryOnResult) => void;
  failBackgroundJob: (jobId: string) => void;
  clearBackgroundJob: (jobId: string) => void;
}

const TryOnContext = createContext<TryOnContextType | undefined>(undefined);

interface TryOnProviderProps {
  children: ReactNode;
}

export function TryOnProvider({ children }: TryOnProviderProps) {
  const [hasClothesForTryOn, setHasClothesForTryOn] = useState(false);
  const [selectedClothesCount, setSelectedClothesCount] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showProfileBadge, setShowProfileBadge] = useState(false);
  const [profileBadgeCount, setProfileBadgeCount] = useState(0);
  const [pendingResults, setPendingResults] = useState<TryOnResult[]>([]);
  const [hasNewResults, setHasNewResults] = useState(false);
  const [backgroundJobs, setBackgroundJobs] = useState<BackgroundJob[]>([]);

  // Refs for notification timeouts
  const notificationTimers = useRef<{ [jobId: string]: NodeJS.Timeout }>({});

  // Memoize setter functions to prevent unnecessary re-renders
  const setHasClothesForTryOnCallback = useCallback((hasClothes: boolean) => {
    setHasClothesForTryOn(hasClothes);
  }, []);

  const setSelectedClothesCountCallback = useCallback((count: number) => {
    setSelectedClothesCount(count);
  }, []);

  const setIsProcessingCallback = useCallback((processing: boolean) => {
    setIsProcessing(processing);
  }, []);

  const setShowProfileBadgeCallback = useCallback((show: boolean) => {
    setShowProfileBadge(show);
  }, []);

  const setProfileBadgeCountCallback = useCallback((count: number) => {
    setProfileBadgeCount(count);
  }, []);

  // Background processing methods
  const startBackgroundProcessing = useCallback((jobData: { userId: string; resultId: string }) => {
    const jobId = `bg_${jobData.resultId}_${Date.now()}`;
    const newJob: BackgroundJob = {
      id: jobId,
      userId: jobData.userId,
      startTime: Date.now(),
      status: 'processing',
      resultId: jobData.resultId,
      notificationScheduled: false,
    };

    console.log('🚀 Starting background processing job:', jobId);
    setBackgroundJobs(prev => [...prev, newJob]);

    // Schedule notification after 20 seconds
    const timer = setTimeout(() => {
      console.log('🔔 Triggering 20-second notification for job:', jobId);
      // Don't increment badge here - let addPendingResult handle it when result is actually ready
      setHasNewResults(true);

      // Mark job as having notification scheduled
      setBackgroundJobs(prev =>
        prev.map(job =>
          job.id === jobId
            ? { ...job, notificationScheduled: true }
            : job
        )
      );

      // Cleanup timer reference
      delete notificationTimers.current[jobId];
    }, 20000); // 20 seconds

    notificationTimers.current[jobId] = timer;
    return jobId;
  }, []);

  const completeBackgroundJob = useCallback((jobId: string, result: TryOnResult) => {
    console.log('✅ Completing background job:', jobId, 'with result:', result.id);

    // Update job status
    setBackgroundJobs(prev =>
      prev.map(job =>
        job.id === jobId
          ? { ...job, status: 'completed' as const }
          : job
      )
    );

    // Add result to pending results for profile
    addPendingResult(result);

    // Clean up notification timer if still active
    if (notificationTimers.current[jobId]) {
      clearTimeout(notificationTimers.current[jobId]);
      delete notificationTimers.current[jobId];
    }
  }, []);

  const failBackgroundJob = useCallback((jobId: string) => {
    console.log('❌ Failing background job:', jobId);

    setBackgroundJobs(prev =>
      prev.map(job =>
        job.id === jobId
          ? { ...job, status: 'failed' as const }
          : job
      )
    );

    // Clean up notification timer
    if (notificationTimers.current[jobId]) {
      clearTimeout(notificationTimers.current[jobId]);
      delete notificationTimers.current[jobId];
    }
  }, []);

  const clearBackgroundJob = useCallback((jobId: string) => {
    console.log('🗑️ Clearing background job:', jobId);

    setBackgroundJobs(prev => prev.filter(job => job.id !== jobId));

    // Clean up notification timer
    if (notificationTimers.current[jobId]) {
      clearTimeout(notificationTimers.current[jobId]);
      delete notificationTimers.current[jobId];
    }
  }, []);

  // Add tracking for recently processed results to prevent duplicates
  const processedResults = useRef<{ [key: string]: number }>({});

  const addPendingResult = useCallback((result: TryOnResult) => {
    console.log('🔄 Adding pending result to queue:', result.id);

    // Check if this result was already processed recently
    const resultKey = result.id;
    const lastProcessed = processedResults.current[resultKey];
    if (lastProcessed && (Date.now() - lastProcessed) < 30000) { // 30 seconds
      console.log('🚫 Result already processed recently, skipping:', result.id);
      return;
    }

    // First check for duplicates without state updates
    setPendingResults(prev => {
      const exists = prev.some(r => {
        if (r.id === result.id) return true;
        if (r.result_image_url && result.result_image_url &&
            r.result_image_url === result.result_image_url) {
          console.log('🚫 Duplicate detected by image URL:', result.result_image_url);
          return true;
        }
        if (r.avatar_id === result.avatar_id && r.created_at && result.created_at) {
          const timeDiff = Math.abs(new Date(r.created_at).getTime() - new Date(result.created_at).getTime());
          if (timeDiff < 5000) {
            console.log('🚫 Duplicate detected by avatar + time proximity:', result.id);
            return true;
          }
        }
        return false;
      });

      if (exists) {
        console.log('⚠️ Result already in queue, skipping:', result.id);
        return prev;
      }

      // Mark as processed
      processedResults.current[resultKey] = Date.now();

      const newResults = [...prev, result];
      console.log('✅ Pending results queue updated. Total:', newResults.length);
      return newResults;
    });

    // Update badge states separately to prevent re-render cascade
    setProfileBadgeCount(prevCount => prevCount + 1);
    setShowProfileBadge(true);
    setHasNewResults(true);
    console.log('🔔 New results flag set to true');
  }, []);

  const getAndClearPendingResults = useCallback((): TryOnResult[] => {
    console.log('🎯 Getting and clearing pending results');
    setPendingResults(prev => {
      console.log('📊 Clearing pending results. Count:', prev.length);
      return [];
    });
    return pendingResults;
  }, []);

  const markResultsAsRead = useCallback(() => {
    console.log('✅ Marking results as read');
    setHasNewResults(false);
    // Clear the badge when results are read
    setShowProfileBadge(false);
    setProfileBadgeCount(0);
    // Clear pending results since they've been viewed
    setPendingResults([]);
  }, []);

  const value: TryOnContextType = useMemo(() => ({
    hasClothesForTryOn,
    selectedClothesCount,
    isProcessing,
    showProfileBadge,
    profileBadgeCount,
    pendingResults,
    hasNewResults,
    backgroundJobs,
    setHasClothesForTryOn: setHasClothesForTryOnCallback,
    setSelectedClothesCount: setSelectedClothesCountCallback,
    setIsProcessing: setIsProcessingCallback,
    setShowProfileBadge: setShowProfileBadgeCallback,
    setProfileBadgeCount: setProfileBadgeCountCallback,
    addPendingResult,
    getAndClearPendingResults,
    markResultsAsRead,
    startBackgroundProcessing,
    completeBackgroundJob,
    failBackgroundJob,
    clearBackgroundJob,
  }), [
    hasClothesForTryOn,
    selectedClothesCount,
    isProcessing,
    showProfileBadge,
    profileBadgeCount,
    pendingResults,
    hasNewResults,
    backgroundJobs,
    setHasClothesForTryOnCallback,
    setSelectedClothesCountCallback,
    setIsProcessingCallback,
    setShowProfileBadgeCallback,
    setProfileBadgeCountCallback,
    addPendingResult,
    getAndClearPendingResults,
    markResultsAsRead,
    startBackgroundProcessing,
    completeBackgroundJob,
    failBackgroundJob,
    clearBackgroundJob,
  ]);

  return (
    <TryOnContext.Provider value={value}>
      {children}
    </TryOnContext.Provider>
  );
}

export function useTryOnContext(): TryOnContextType {
  const context = useContext(TryOnContext);
  if (context === undefined) {
    throw new Error('useTryOnContext must be used within a TryOnProvider');
  }
  return context;
} 