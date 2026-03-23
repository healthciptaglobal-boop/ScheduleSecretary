import { Schedule } from '../types';
import { format, parseISO } from 'date-fns';
import { enUS } from 'date-fns/locale';
import { motion } from 'motion/react';
import { ArrowLeft, Edit2, Plus, FileText, ExternalLink, Share2, MapPin } from 'lucide-react';

interface DailyScheduleProps {
  date: string;
  schedules: Schedule[];
  onBack: () => void;
  onEdit: (schedule: Schedule) => void;
  onAdd: () => void;
}

export default function DailySchedule({ date, schedules, onBack, onEdit, onAdd }: DailyScheduleProps) {
  const hours = Array.from({ length: 25 }, (_, i) => i); // 0:00 to 24:00
  const hourWidth = 40; // Reduced from 80 (50% shorter)

  const toDate = (d: any) => {
    if (!d) return new Date();
    if (d instanceof Date) return d;
    if (typeof d.toDate === 'function') return d.toDate();
    if (typeof d === 'string') return parseISO(d);
    return new Date(d);
  };

  const sortedSchedules = [...schedules].sort((a, b) => {
    if (a.isAllDay && !b.isAllDay) return -1;
    if (!a.isAllDay && b.isAllDay) return 1;
    const timeA = a.fromTime || '00:00';
    const timeB = b.fromTime || '00:00';
    return timeA.localeCompare(timeB);
  });

  const getTimePosition = (timeStr: string | undefined) => {
    if (!timeStr) return 0;
    const [h, m] = timeStr.split(':').map(Number);
    const totalMinutes = h * 60 + m;
    return (totalMinutes / 60) * hourWidth;
  };

  const handleShare = async (file: { name: string, url: string, type?: string }) => {
    if (!file.url) {
      alert('Error: File URL is missing');
      return;
    }

    try {
      // Fetch the file and convert to File object for sharing
      const response = await fetch(file.url);
      if (!response.ok) throw new Error('Failed to fetch file');
      const blob = await response.blob();
      
      // Determine mime type
      const mimeType = file.type || blob.type || 'application/octet-stream';
      const fileObject = new File([blob], file.name, { type: mimeType });

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [fileObject] })) {
        await navigator.share({
          files: [fileObject],
          title: file.name,
        });
      } else if (navigator.share) {
        // Fallback to URL sharing if files sharing is not supported
        await navigator.share({
          title: file.name,
          url: file.url
        });
      } else {
        throw new Error('Web Share API not supported');
      }
    } catch (err) {
      console.error('Error sharing:', err);
      // Fallback: copy to clipboard
      try {
        await navigator.clipboard.writeText(file.url);
        alert('Link copied to clipboard!');
      } catch (clipErr) {
        console.error('Clipboard error:', clipErr);
        window.prompt('Copy this link to share:', file.url);
      }
    }
  };

  const handleShareSchedule = async (s: Schedule) => {
    const locationLink = s.location ? `https://maps.google.com/?q=${encodeURIComponent(s.location)}` : '';
    const shareText = `${s.activity}${s.location ? `\nLocation: ${s.location}\nMaps: ${locationLink}` : ''}${s.description ? `\n\n${s.description}` : ''}`;
    
    try {
      if (navigator.share) {
        await navigator.share({
          title: s.activity,
          text: shareText,
          url: locationLink || undefined
        });
      } else {
        await navigator.clipboard.writeText(shareText);
        alert('Schedule details copied to clipboard!');
      }
    } catch (err) {
      console.error('Error sharing schedule:', err);
    }
  };

  const allFiles = schedules.flatMap(s => s.files || []);

  const totalIncome = schedules.reduce((acc, s) => acc + (s.income || 0), 0);
  const totalExpenses = schedules.reduce((acc, s) => acc + (s.expenses || 0), 0);

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(val);
  };

  return (
    <div className="min-h-[100dvh] bg-[#1a0b2e] text-white p-4 md:p-8 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] font-sans overflow-x-hidden">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-6">
            <button 
              onClick={onBack} 
              className="p-3 bg-white/5 hover:bg-white/10 rounded-2xl border border-white/10 transition-all active:scale-95 group"
            >
              <ArrowLeft className="w-6 h-6 text-purple-400 group-hover:text-white transition-colors" />
            </button>
            <div className="space-y-1">
              <h1 className="text-3xl md:text-4xl font-black tracking-tighter">
                {format(toDate(date), 'EEEE, d MMMM yyyy', { locale: enUS }).toUpperCase()}
              </h1>
              <p className="text-purple-400 text-xs font-bold tracking-widest uppercase">Daily Schedule Overview</p>
            </div>
          </div>
          
          <div className="flex gap-4">
            <div className="bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-2xl backdrop-blur-md min-w-[140px]">
              <div className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest mb-1">Total Income</div>
              <div className="text-xl font-black text-emerald-500">Rp {formatCurrency(totalIncome)}</div>
            </div>
            <div className="bg-red-500/10 border border-red-500/20 p-4 rounded-2xl backdrop-blur-md min-w-[140px]">
              <div className="text-[10px] font-bold text-red-400 uppercase tracking-widest mb-1">Total Spend</div>
              <div className="text-xl font-black text-red-500">Rp {formatCurrency(totalExpenses)}</div>
            </div>
          </div>
        </div>

        {/* Unified Chart Area */}
        <div className="bg-white/5 backdrop-blur-xl rounded-3xl border border-white/10 overflow-hidden shadow-2xl">
          <div className="overflow-x-auto custom-scrollbar">
            <div className="min-w-max" style={{ width: hours.length * hourWidth + 200 }}>
              {/* Hours Header */}
              <div className="flex border-b border-white/5 bg-white/5 sticky top-0 z-20">
                <div className="w-32 flex-shrink-0 border-r border-white/5 bg-[#1a0b2e]/80 backdrop-blur-md sticky left-0 z-30" />
                {hours.map(h => (
                  <div key={h} className="text-[9px] font-bold text-gray-500 py-4 border-r border-white/5 text-center" style={{ width: hourWidth }}>
                    {h.toString().padStart(2, '0')}:00
                  </div>
                ))}
                <div className="w-24 flex-shrink-0" />
              </div>

              {/* Rows */}
              <div className="divide-y divide-white/5">
                {sortedSchedules.map((s, idx) => (
                  <div key={idx} className="flex items-stretch group hover:bg-white/[0.02] transition-colors">
                    {/* Left: Info (Sticky) */}
                    <div className="w-32 flex-shrink-0 p-4 border-r border-white/5 flex flex-col justify-center sticky left-0 z-10 bg-[#1a0b2e]/90 backdrop-blur-md group-hover:bg-[#251240] transition-colors">
                      <div className="text-[8px] font-bold text-purple-400 uppercase tracking-widest mb-1">
                        {s.isAllDay ? 'All day' : `${s.fromTime} - ${s.toTime}`}
                      </div>
                      <div className="font-bold text-xs leading-tight text-white group-hover:text-purple-200 transition-colors">
                        {s.activity}
                      </div>
                      {(s.income > 0 || s.expenses > 0) && (
                        <div className="mt-2 flex flex-col gap-1">
                          {s.income > 0 && (
                            <div className="text-[8px] font-bold text-emerald-400 flex items-center gap-1">
                              <span className="w-1 h-1 rounded-full bg-emerald-400" />
                              +{formatCurrency(s.income)}
                            </div>
                          )}
                          {s.expenses > 0 && (
                            <div className="text-[8px] font-bold text-red-400 flex items-center gap-1">
                              <span className="w-1 h-1 rounded-full bg-red-400" />
                              -{formatCurrency(s.expenses)}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Middle: Chart Bar */}
                    <div className="relative flex-grow h-20" style={{ width: hours.length * hourWidth }}>
                      {/* Grid Lines */}
                      <div className="absolute inset-0 flex">
                        {hours.map(h => (
                          <div key={h} className="h-full border-r border-white/[0.03]" style={{ width: hourWidth }} />
                        ))}
                      </div>

                      {/* The Bar */}
                      <motion.div 
                        initial={{ scaleX: 0, opacity: 0 }}
                        animate={{ scaleX: 1, opacity: 1 }}
                        className={`absolute top-4 h-12 rounded-2xl flex items-center overflow-hidden transition-all shadow-lg ${
                          s.isAllDay 
                            ? 'bg-gradient-to-r from-purple-600 to-indigo-600 border border-purple-400/30' 
                            : 'bg-gradient-to-r from-blue-600 to-cyan-600 border border-blue-400/30'
                        }`}
                        style={{ 
                          left: s.isAllDay ? 0 : getTimePosition(s.fromTime),
                          width: s.isAllDay ? (hours.length - 1) * hourWidth : (getTimePosition(s.toTime) - getTimePosition(s.fromTime)) || 20,
                          minWidth: s.isAllDay ? 'auto' : '12px',
                          transformOrigin: 'left'
                        }}
                      >
                        {s.isAllDay && (
                          <div className="sticky left-[140px] px-4 py-2 flex flex-col justify-center h-full min-w-max">
                            <div className="text-white font-bold text-[10px] leading-none uppercase tracking-wider">
                              {s.activity}
                            </div>
                            {s.location && (
                              <div className="text-white/70 text-[8px] mt-1 font-medium leading-none flex items-center gap-1">
                                <MapPin className="w-2 h-2" />
                                {s.location}
                              </div>
                            )}
                          </div>
                        )}
                      </motion.div>
                    </div>

                    {/* Right: Actions */}
                    <div className="w-24 flex-shrink-0 flex flex-col items-center justify-center p-3 gap-2">
                      <button 
                        onClick={() => onEdit(s)}
                        className="w-full bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-2 rounded-xl text-[9px] font-bold uppercase tracking-widest transition-all active:scale-95 flex items-center justify-center gap-2"
                      >
                        <Edit2 className="w-3 h-3 text-purple-400" />
                        Edit
                      </button>
                      <button 
                        onClick={() => handleShareSchedule(s)}
                        className="w-full bg-purple-600 hover:bg-purple-700 text-white px-3 py-2 rounded-xl text-[9px] font-bold uppercase tracking-widest transition-all active:scale-95 flex items-center justify-center gap-2 shadow-lg shadow-purple-600/20"
                      >
                        <Share2 className="w-3 h-3" />
                        Share
                      </button>
                    </div>
                  </div>
                ))}

                {sortedSchedules.length === 0 && (
                  <div className="text-center py-32 text-gray-500 font-medium italic bg-white/5">
                    No schedules for this day.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Section */}
        <div className="grid grid-cols-1 lg:grid-cols-[200px_1fr] gap-12 pt-12 border-t border-white/5">
          {/* Input Button */}
          <div className="flex flex-col gap-4">
            <button 
              onClick={onAdd}
              className="w-full bg-gradient-to-br from-purple-600 to-blue-600 text-white px-8 py-5 rounded-3xl font-black text-xl border border-white/10 shadow-2xl hover:shadow-purple-500/20 transition-all active:scale-95 uppercase tracking-widest flex items-center justify-center gap-3"
            >
              <Plus className="w-6 h-6" />
              INPUT
            </button>
            <p className="text-[10px] text-gray-500 text-center font-bold uppercase tracking-widest">Add new schedule</p>
          </div>

          {/* Document List */}
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-black tracking-tighter uppercase">Documents</h2>
              <span className="text-[10px] font-bold text-purple-400 bg-purple-400/10 px-3 py-1 rounded-full uppercase tracking-widest">
                {allFiles.length} Files
              </span>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {allFiles.length > 0 ? (
                allFiles.map((file, i) => (
                  <motion.div 
                    key={i}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.1 }}
                    className="flex items-center justify-between p-5 bg-white/5 border border-white/10 rounded-3xl hover:bg-white/10 hover:border-purple-500/30 transition-all group"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-12 h-12 rounded-2xl bg-purple-500/10 flex items-center justify-center flex-shrink-0 group-hover:bg-purple-500/20 transition-colors">
                        <FileText className="w-6 h-6 text-purple-400" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">{file.name}</div>
                        <div className="text-[10px] text-gray-500 font-medium uppercase tracking-wider">Document File</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <a 
                        href={file.url} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="p-2 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white rounded-xl transition-all"
                        title="View"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                      <button 
                        onClick={() => handleShare(file)}
                        className="p-2 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white rounded-xl transition-all"
                        title="Share"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.div>
                ))
              ) : (
                <div className="col-span-full text-gray-500 italic p-12 bg-white/5 border-2 border-dashed border-white/5 rounded-3xl text-center flex flex-col items-center gap-3">
                  <FileText className="w-8 h-8 opacity-20" />
                  <span className="text-sm font-medium">No documents uploaded for today.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
