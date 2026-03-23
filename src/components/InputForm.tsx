import { useState, useEffect } from 'react';
import { collection, addDoc, updateDoc, doc, serverTimestamp, deleteDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, uploadBytesResumable } from 'firebase/storage';
import { db, storage, auth } from '../firebase';
import { UserProfile, Schedule } from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { motion } from 'motion/react';
import { ArrowLeft, Save, Upload, X, FileText, Loader2 } from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import { eachDayOfInterval, format, parseISO, isAfter, isSameDay, addMonths, isBefore } from 'date-fns';

interface InputFormProps {
  userProfile: UserProfile;
  initialData: Schedule | null;
  onBack: () => void;
}

export default function InputForm({ userProfile, initialData, onBack }: InputFormProps) {
  const [formData, setFormData] = useState<Partial<Schedule>>(initialData || {
    userId: userProfile.uid,
    fromDate: new Date().toISOString().split('T')[0],
    toDate: '',
    fromTime: '08:00',
    toTime: '09:00',
    isAllDay: false,
    isMonthly: false,
    isWeekly: false,
    isDaily: false,
    activity: '',
    location: '',
    description: '',
    expenses: 0,
    income: 0,
    files: []
  });

  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isManualAllDay, setIsManualAllDay] = useState(initialData?.isAllDay || false);

  useEffect(() => {
    if (initialData) {
      setFormData(prev => ({ ...prev, ...initialData }));
      setIsManualAllDay(initialData.isAllDay || false);
    }
  }, [initialData]);

  useEffect(() => {
    const isRangeNoRecurrence = !formData.isMonthly && !formData.isWeekly && !formData.isDaily && 
                                formData.fromDate && formData.toDate && formData.fromDate !== formData.toDate;
    
    const shouldBeAllDay = isManualAllDay || !!isRangeNoRecurrence;
    
    if (formData.isAllDay !== shouldBeAllDay) {
      setFormData(prev => ({ ...prev, isAllDay: shouldBeAllDay }));
    }
  }, [formData.fromDate, formData.toDate, formData.isMonthly, formData.isWeekly, formData.isDaily, isManualAllDay, formData.isAllDay]);

  const handleSave = async () => {
    setError(null);
    // If activity is empty and we are editing an existing record, delete it
    if (!formData.activity && initialData?.id) {
      if (!showDeleteConfirm) {
        setShowDeleteConfirm(true);
        return;
      }

      setLoading(true);
      try {
        await deleteDoc(doc(db, 'schedules', initialData.id));
        onBack();
        return;
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `schedules/${initialData.id}`);
        setError("Failed to delete activity.");
        setLoading(false);
        return;
      }
    }

    if (!formData.activity || !formData.fromDate) {
      setError("Activity and Start Date are required!");
      return;
    }

    setLoading(true);
    try {
      const toDateObj = (d: any) => {
        if (!d) return null;
        let date: Date;
        if (d instanceof Date) {
          date = d;
        } else if (typeof d.toDate === 'function') {
          date = d.toDate();
        } else if (typeof d === 'string') {
          date = parseISO(d);
        } else {
          date = new Date(d);
        }
        return isNaN(date.getTime()) ? null : date;
      };

      const startDate = toDateObj(formData.fromDate);
      const endDate = toDateObj(formData.toDate) || startDate;
      
      if (!startDate || isNaN(startDate.getTime())) {
        alert("Invalid start date");
        setLoading(false);
        return;
      }

      if (formData.toDate && (!endDate || isNaN(endDate.getTime()))) {
        alert("Invalid end date");
        setLoading(false);
        return;
      }

      let days: Date[] = [];

      if (formData.isMonthly) {
        let current = new Date(startDate);
        while (isBefore(current, endDate) || isSameDay(current, endDate)) {
          days.push(new Date(current));
          current = addMonths(current, 1);
        }
      } else if (formData.isWeekly) {
        if (isAfter(startDate, endDate)) {
          alert("Start date cannot be after end date");
          setLoading(false);
          return;
        }
        days = eachDayOfInterval({ start: startDate, end: endDate }).filter(d => d.getDay() === startDate.getDay());
      } else if (formData.isDaily) {
        if (isAfter(startDate, endDate)) {
          alert("Start date cannot be after end date");
          setLoading(false);
          return;
        }
        days = eachDayOfInterval({ start: startDate, end: endDate });
      } else {
        // Default: Single day or simple range if toDate exists but no recurrence checked
        // If it's a range without recurrence, we treat it as ONE record spanning multiple days
        days = [startDate];
      }

      if (days.length > 1) {
        for (let i = 0; i < days.length; i++) {
          const currentDayStr = format(days[i], 'yyyy-MM-dd');
          const scheduleData = {
            ...formData,
            fromDate: currentDayStr,
            toDate: currentDayStr, // Each entry is for a single day
            userId: userProfile.uid,
          };

          if (i === 0 && initialData?.id) {
            // Update the existing one for the first day
            try {
              await updateDoc(doc(db, 'schedules', initialData.id), {
                ...scheduleData,
                updatedAt: serverTimestamp()
              });
            } catch (error) {
              handleFirestoreError(error, OperationType.UPDATE, `schedules/${initialData.id}`);
            }
          } else {
            // Add new ones for subsequent days (or all days if not editing)
            try {
              await addDoc(collection(db, 'schedules'), {
                ...scheduleData,
                createdAt: serverTimestamp()
              });
            } catch (error) {
              handleFirestoreError(error, OperationType.CREATE, 'schedules');
            }
          }
        }
      } else {
        // Single day save
        if (initialData?.id) {
          try {
            await updateDoc(doc(db, 'schedules', initialData.id), {
              ...formData,
              updatedAt: serverTimestamp()
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, `schedules/${initialData.id}`);
          }
        } else {
          try {
            await addDoc(collection(db, 'schedules'), {
              ...formData,
              userId: userProfile.uid,
              createdAt: serverTimestamp()
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, 'schedules');
          }
        }
      }
      
      // Sync to backend (Google Sheets/Drive) - Optional: only sync the first one or a summary
      try {
        await fetch('/api/sync-schedule', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ schedule: formData, user: userProfile })
        });
      } catch (syncError) {
        console.warn("Sync to Google Sheets failed, but schedule was saved to Firestore:", syncError);
      }

      onBack();
    } catch (error) {
      console.error("Error saving schedule", error);
      alert("Failed to save schedule.");
    } finally {
      setLoading(false);
    }
  };

  const onDrop = async (acceptedFiles: File[], fileRejections: any[]) => {
    if (!userProfile.isSubscribed) {
      alert("File upload is only available in Subscribe Mode Pro.");
      return;
    }

    if (fileRejections.length > 0) {
      const isTooLarge = fileRejections.some(r => r.errors.some(e => e.code === 'file-too-large'));
      if (isTooLarge) {
        alert("Please ensure that the uploaded file size does not exceed 10 MB.");
      } else {
        alert("Beberapa file ditolak. Pastikan format file sesuai.");
      }
      return;
    }

    if (acceptedFiles.length === 0) return;
    
    if (!auth.currentUser) {
      alert("Sesi Anda telah berakhir. Silakan masuk kembali.");
      return;
    }
    
    setUploading(true);
    setUploadProgress(1); // Start at 1% to show "Uploading" immediately
    console.log("Starting upload for", acceptedFiles.length, "files to Firebase Storage bucket:", storage.app.options.storageBucket);
    
    try {
      const uploadedFiles = [];
      
      for (let i = 0; i < acceptedFiles.length; i++) {
        const file = acceptedFiles[i];
        const sanitizedName = file.name.replace(/[^a-zA-Z0-9.]/g, '_');
        const filePath = `schedules/${userProfile.uid}/${Date.now()}_${sanitizedName}`;
        
        console.log(`Uploading file ${i + 1}/${acceptedFiles.length}: ${file.name} as ${sanitizedName} to ${filePath}`);
        
        const fileRef = ref(storage, filePath);
        
        // Metadata to help with file identification and CORS
        const metadata = {
          contentType: file.type,
          customMetadata: {
            'originalName': file.name,
            'userId': userProfile.uid
          }
        };
        
        // Using uploadBytesResumable for better progress tracking and debugging
        const uploadTask = uploadBytesResumable(fileRef, file, metadata);

        await new Promise((resolve, reject) => {
          const timeoutId = setTimeout(() => {
            uploadTask.cancel();
            reject(new Error("Upload timeout: File upload took longer than 5 minutes. Please check your internet connection or ensure Firebase Storage CORS is configured."));
          }, 300000); // 5 minutes timeout

          uploadTask.on('state_changed', 
            (snapshot) => {
              const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
              console.log(`Upload is ${progress}% done for ${file.name}`);
              // Update UI progress
              const overallProgress = Math.round(((i + (progress / 100)) / acceptedFiles.length) * 100);
              setUploadProgress(overallProgress);
            }, 
            (error) => {
              clearTimeout(timeoutId);
              console.error("Upload error for file:", file.name, error);
              reject(error);
            }, 
            () => {
              clearTimeout(timeoutId);
              console.log(`Upload successful for ${file.name}`);
              resolve(true);
            }
          );
        });
        
        const url = await getDownloadURL(uploadTask.snapshot.ref);
        uploadedFiles.push({
          name: file.name,
          url: url,
          type: file.type
        });
      }

      setFormData(prev => ({ ...prev, files: [...(prev.files || []), ...uploadedFiles] }));
      console.log("All files uploaded successfully:", uploadedFiles);
    } catch (error: any) {
      console.error("Upload error detail:", error);
      let msg = "Upload failed: " + (error.message || "Unknown error");
      
      if (error.code === 'storage/unauthorized') {
        msg = "Upload failed: Permission denied. Please check your Firebase Storage Rules. Ensure you are logged in and have permission to write to this path.";
      } else if (error.code === 'storage/canceled') {
        msg = "Upload was canceled.";
      } else if (error.code === 'storage/unknown') {
        msg = "Upload failed: An unknown error occurred. This often happens if the Storage Bucket is not properly initialized or if there's a CORS issue.";
      } else if (error.message?.includes('Network Error') || error.code === 'storage/retry-limit-exceeded' || error.message?.includes('CORS') || error.message?.includes('timeout')) {
        msg = "Upload failed: Network/CORS error or Timeout. Please ensure you have run the 'gsutil cors set cors.json gs://schedule-secretary-8a404.firebasestorage.app' command in Google Cloud Shell.";
      }
      
      alert(msg);
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const { getRootProps, getInputProps } = useDropzone({ 
    onDrop,
    maxSize: 10 * 1024 * 1024,
    accept: {
      'application/pdf': ['.pdf'],
      'application/msword': ['.doc'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
      'application/vnd.ms-powerpoint': ['.ppt'],
      'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
      'application/vnd.ms-excel': ['.xls'],
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png']
    }
  } as any);

  const formatNumber = (val: number | undefined) => {
    if (val === undefined || val === null || isNaN(val)) return '';
    return val.toLocaleString('id-ID');
  };

  const parseNumber = (val: string) => {
    const clean = val.replace(/\D/g, '');
    return clean ? parseInt(clean, 10) : 0;
  };

  return (
    <div className="min-h-[100dvh] bg-[#1a0b2e] text-white p-6 pb-[calc(8rem+env(safe-area-inset-bottom))] pt-[calc(1.5rem+env(safe-area-inset-top))] font-sans overflow-y-auto">
      <div className="max-w-xl mx-auto space-y-8">
        <div className="flex items-center gap-6 mb-12">
          <button 
            onClick={onBack} 
            className="p-3 bg-white/5 hover:bg-white/10 rounded-2xl border border-white/10 transition-all active:scale-95 group"
          >
            <ArrowLeft className="w-6 h-6 text-purple-400 group-hover:text-white transition-colors" />
          </button>
          <div className="space-y-1">
            <h1 className="text-4xl font-black tracking-tighter uppercase">INPUT</h1>
            <p className="text-purple-400 text-[10px] font-bold tracking-widest uppercase">Schedule Details</p>
          </div>
        </div>

        <div className="bg-white/5 backdrop-blur-xl rounded-[2.5rem] border border-white/10 p-8 space-y-8 shadow-2xl">
          <div className="grid grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase text-gray-500 tracking-widest ml-1">From Date</label>
              <input 
                type="date" 
                value={formData.fromDate}
                onChange={e => setFormData({ ...formData, fromDate: e.target.value })}
                className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 font-bold text-white text-base focus:ring-2 focus:ring-purple-500 transition-all outline-none"
              />
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase text-gray-500 tracking-widest ml-1">To Date</label>
              <input 
                type="date" 
                value={formData.toDate}
                onChange={e => setFormData({ ...formData, toDate: e.target.value })}
                className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 font-bold text-white text-base focus:ring-2 focus:ring-purple-500 transition-all outline-none"
              />
            </div>
          </div>

          <div className="flex justify-between items-center p-4 bg-white/5 rounded-3xl border border-white/5">
            <label className="flex flex-col items-center gap-2 cursor-pointer group flex-1">
              <span className="text-[10px] font-bold uppercase text-gray-500 group-hover:text-white transition-colors">MONTHLY</span>
              <div className="relative">
                <input 
                  type="checkbox" 
                  checked={formData.isMonthly}
                  onChange={e => setFormData({ ...formData, isMonthly: e.target.checked, isWeekly: false, isDaily: false })}
                  className="peer sr-only" 
                />
                <div className="w-6 h-6 border-2 border-white/20 rounded-lg peer-checked:bg-purple-600 peer-checked:border-purple-600 transition-all" />
                <div className="absolute inset-0 flex items-center justify-center opacity-0 peer-checked:opacity-100 transition-opacity">
                  <div className="w-2 h-2 bg-white rounded-full" />
                </div>
              </div>
            </label>
            <label className="flex flex-col items-center gap-2 cursor-pointer group flex-1 border-x border-white/5">
              <span className="text-[10px] font-bold uppercase text-gray-500 group-hover:text-white transition-colors">WEEKLY</span>
              <div className="relative">
                <input 
                  type="checkbox" 
                  checked={formData.isWeekly}
                  onChange={e => setFormData({ ...formData, isWeekly: e.target.checked, isMonthly: false, isDaily: false })}
                  className="peer sr-only" 
                />
                <div className="w-6 h-6 border-2 border-white/20 rounded-lg peer-checked:bg-purple-600 peer-checked:border-purple-600 transition-all" />
                <div className="absolute inset-0 flex items-center justify-center opacity-0 peer-checked:opacity-100 transition-opacity">
                  <div className="w-2 h-2 bg-white rounded-full" />
                </div>
              </div>
            </label>
            <label className="flex flex-col items-center gap-2 cursor-pointer group flex-1">
              <span className="text-[10px] font-bold uppercase text-gray-500 group-hover:text-white transition-colors">DAILY</span>
              <div className="relative">
                <input 
                  type="checkbox" 
                  checked={formData.isDaily}
                  onChange={e => setFormData({ ...formData, isDaily: e.target.checked, isMonthly: false, isWeekly: false })}
                  className="peer sr-only" 
                />
                <div className="w-6 h-6 border-2 border-white/20 rounded-lg peer-checked:bg-purple-600 peer-checked:border-purple-600 transition-all" />
                <div className="absolute inset-0 flex items-center justify-center opacity-0 peer-checked:opacity-100 transition-opacity">
                  <div className="w-2 h-2 bg-white rounded-full" />
                </div>
              </div>
            </label>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-6 items-end">
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase text-gray-500 tracking-widest ml-1">from Time</label>
              <input 
                type="time" 
                value={formData.fromTime}
                onChange={e => setFormData({ ...formData, fromTime: e.target.value })}
                className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 font-bold text-white text-base focus:ring-2 focus:ring-purple-500 transition-all outline-none"
              />
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase text-gray-500 tracking-widest ml-1">to Time</label>
              <input 
                type="time" 
                value={formData.toTime}
                onChange={e => setFormData({ ...formData, toTime: e.target.value })}
                className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 font-bold text-white text-base focus:ring-2 focus:ring-purple-500 transition-all outline-none"
              />
            </div>
            <label className="flex flex-col md:flex-row items-center md:gap-3 cursor-pointer group mb-4 col-span-2 md:col-span-1 bg-white/5 md:bg-transparent p-4 md:p-0 rounded-2xl border border-white/5 md:border-none">
              <span className="text-[10px] md:text-xs font-bold uppercase text-gray-500 md:text-gray-400 group-hover:text-white transition-colors mb-2 md:mb-0">All day</span>
              <div className="relative">
                <input 
                  type="checkbox" 
                  checked={formData.isAllDay}
                  onChange={e => setIsManualAllDay(e.target.checked)}
                  className="peer sr-only" 
                />
                <div className="w-6 h-6 border-2 border-white/20 rounded-lg peer-checked:bg-purple-600 peer-checked:border-purple-600 transition-all" />
                <div className="absolute inset-0 flex items-center justify-center opacity-0 peer-checked:opacity-100 transition-opacity">
                  <div className="w-2 h-2 bg-white rounded-full" />
                </div>
              </div>
            </label>
          </div>

          <div className="space-y-2">
            <label className="text-[10px] font-bold uppercase text-gray-500 tracking-widest ml-1">Activity</label>
            <textarea 
              rows={2}
              value={formData.activity}
              onChange={e => setFormData({ ...formData, activity: e.target.value })}
              className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 font-bold text-white text-base focus:ring-2 focus:ring-purple-500 transition-all outline-none resize-none"
              placeholder="What are you planning?"
            />
          </div>

          <div className="space-y-2">
            <label className="text-[10px] font-bold uppercase text-gray-500 tracking-widest ml-1">Location</label>
            <input 
              type="text" 
              value={formData.location}
              onChange={e => setFormData({ ...formData, location: e.target.value })}
              className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 font-bold text-white text-base focus:ring-2 focus:ring-purple-500 transition-all outline-none"
              placeholder="Where will it be?"
            />
          </div>

          <div className="space-y-2">
            <label className="text-[10px] font-bold uppercase text-gray-500 tracking-widest ml-1">Description</label>
            <textarea 
              rows={3}
              value={formData.description}
              onChange={e => setFormData({ ...formData, description: e.target.value })}
              className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 font-bold text-white text-base focus:ring-2 focus:ring-purple-500 transition-all outline-none resize-none"
              placeholder="Any additional notes..."
            />
          </div>

          {/* File Uploads */}
          <div className="space-y-4">
            <div 
              {...getRootProps()} 
              className={`border-2 border-dashed rounded-3xl p-8 text-center cursor-pointer transition-all relative overflow-hidden ${
                !userProfile.isSubscribed 
                  ? 'bg-white/5 border-white/5 opacity-50' 
                  : 'bg-white/5 border-white/20 hover:bg-white/10 hover:border-purple-500/50'
              }`}
            >
              <input {...getInputProps()} />
              {!userProfile.isSubscribed && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-[2px] z-10">
                  <div className="bg-gradient-to-r from-purple-600 to-pink-600 text-white px-4 py-1.5 rounded-full text-[10px] font-black uppercase shadow-xl">
                    PRO ONLY
                  </div>
                </div>
              )}
              {uploading ? (
                <div className="flex flex-col items-center justify-center space-y-4 py-4">
                  <div className="relative w-20 h-20">
                    <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                      <circle
                        className="text-white/10 stroke-current"
                        strokeWidth="3"
                        fill="none"
                        cx="18" cy="18" r="16"
                      />
                      <circle
                        className="text-purple-500 stroke-current transition-all duration-300 ease-out"
                        strokeWidth="3"
                        strokeDasharray={`${uploadProgress}, 100`}
                        strokeLinecap="round"
                        fill="none"
                        cx="18" cy="18" r="16"
                      />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="text-xs font-black text-white">
                        {uploadProgress === 0 ? '...' : `${uploadProgress}%`}
                      </span>
                    </div>
                  </div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-400">
                    {uploadProgress === 0 ? 'Connecting...' : `Uploading... ${uploadProgress}%`}
                  </p>
                </div>
              ) : (
                <>
                  <div className="w-16 h-16 bg-purple-500/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <Upload className="w-8 h-8 text-purple-400" />
                  </div>
                  <p className="text-sm font-bold text-white mb-1 uppercase tracking-widest">Click or drag files</p>
                  <p className="text-[10px] text-gray-500 uppercase tracking-widest">Max 10 MB per file</p>
                </>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {formData.files?.map((file, idx) => (
                <motion.div 
                  key={idx}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="flex items-center justify-between bg-white/5 border border-white/10 rounded-2xl p-4 group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText className="w-5 h-5 text-purple-400 flex-shrink-0" />
                    <span className="text-xs font-bold text-white truncate">{file.name}</span>
                  </div>
                  <button 
                    onClick={() => setFormData(prev => ({ ...prev, files: prev.files?.filter((_, i) => i !== idx) }))}
                    className="p-2 text-gray-500 hover:text-red-400 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </motion.div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase text-gray-500 tracking-widest ml-1">Expenses</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-emerald-500 font-bold text-sm">Rp</span>
                <input 
                  type="text" 
                  value={formatNumber(formData.expenses)}
                  onChange={e => setFormData({ ...formData, expenses: parseNumber(e.target.value) })}
                  className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 pl-12 font-bold text-white text-base focus:ring-2 focus:ring-purple-500 transition-all outline-none"
                  placeholder="0"
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase text-gray-500 tracking-widest ml-1">Income</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-emerald-500 font-bold text-sm">Rp</span>
                <input 
                  type="text" 
                  value={formatNumber(formData.income)}
                  onChange={e => setFormData({ ...formData, income: parseNumber(e.target.value) })}
                  className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 pl-12 font-bold text-white text-base focus:ring-2 focus:ring-purple-500 transition-all outline-none"
                  placeholder="0"
                />
              </div>
            </div>
          </div>

          {error && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-red-500/10 border border-red-500/20 p-4 rounded-2xl text-red-400 text-xs font-bold uppercase tracking-widest text-center"
            >
              {error}
            </motion.div>
          )}

          <div className="flex gap-4 pt-4">
            <button 
              onClick={handleSave}
              disabled={loading || uploading}
              className="flex-1 bg-gradient-to-br from-purple-600 to-indigo-600 text-white py-5 rounded-3xl font-black uppercase tracking-[0.2em] text-xs hover:shadow-xl hover:shadow-purple-500/20 transition-all active:scale-95 flex items-center justify-center gap-3 disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : uploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
              {loading ? 'Saving...' : uploading ? 'Uploading...' : 'Save Schedule'}
            </button>
            <button 
              onClick={onBack}
              className="flex-1 bg-white/5 border border-white/10 text-white py-5 rounded-3xl font-black uppercase tracking-[0.2em] text-xs hover:bg-white/10 transition-all active:scale-95 flex items-center justify-center gap-3"
            >
              <ArrowLeft className="w-5 h-5" /> Back
            </button>
          </div>
        </div>

        {showDeleteConfirm && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-6 z-50">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-[#1a0b2e] border border-white/10 p-8 rounded-[2.5rem] max-w-xs w-full space-y-6 shadow-2xl"
            >
              <div className="text-center space-y-2">
                <p className="font-black uppercase tracking-tighter text-xl text-white leading-tight">Activity is empty.</p>
                <p className="text-gray-400 text-xs font-bold uppercase tracking-widest">Delete this event?</p>
              </div>
              <div className="flex flex-col gap-3">
                <button 
                  onClick={handleSave}
                  className="w-full bg-red-600 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-red-700 transition-all active:scale-95"
                >
                  Yes, Delete
                </button>
                <button 
                  onClick={() => setShowDeleteConfirm(false)}
                  className="w-full bg-white/5 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-white/10 transition-all active:scale-95"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </div>
    </div>
  );
}
