import { useState, useEffect, useRef } from 'react';
import { collection, query, where, onSnapshot, orderBy } from 'firebase/firestore';
import { db } from '../firebase';
import { UserProfile, Schedule, ViewType } from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { format, addDays, startOfWeek, isSameDay, parseISO } from 'date-fns';
import * as locales from 'date-fns/locale';
import { motion, AnimatePresence } from 'motion/react';
import { Calendar, Plus, MessageSquare, MapPin, Clock, Edit2, Settings, Info } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface HomeProps {
  userProfile: UserProfile;
  selectedDate: string;
  onNavigate: (view: ViewType) => void;
  onEdit: (schedule: Schedule) => void;
  onDateSelect: (date: string) => void;
}

// Mock holidays for demonstration
const MOCK_HOLIDAYS: Record<string, Record<string, string>> = {
  'ID': {
    '2026-01-01': "New Year's Day",
    '2026-03-20': 'Nyepi Day',
    '2026-03-31': 'Eid al-Fitr',
  },
  'US': {
    '2026-01-01': "New Year's Day",
    '2026-01-19': 'Martin Luther King Jr. Day',
    '2026-02-16': "Presidents' Day",
  }
};

export default function Home({ userProfile, selectedDate, onNavigate, onEdit, onDateSelect }: HomeProps) {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [activeDate, setActiveDate] = useState(selectedDate);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const todayRef = useRef<HTMLDivElement>(null);

  const userLocale = (locales as any)[userProfile.language || 'enUS'] || locales.enUS;

  useEffect(() => {
    const q = query(
      collection(db, 'schedules'),
      where('userId', '==', userProfile.uid),
      orderBy('fromDate', 'asc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Schedule));
      setSchedules(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'schedules');
    });

    return () => unsubscribe();
  }, [userProfile.uid]);

  // Helper to safely get a Date object from a string or Date
  const toDate = (date: any) => {
    if (!date) return new Date();
    if (date instanceof Date) return date;
    if (typeof date.toDate === 'function') return date.toDate();
    if (typeof date === 'string') return parseISO(date);
    return new Date(date);
  };

  // Generate 90 days: 30 days past, 60 days future from today
  // But ensure selectedDate is within range if it's far away
  const today = new Date();
  const baseDate = toDate(selectedDate);
  
  // If selectedDate is more than 30 days away from today, center around it
  const diffDays = Math.abs((baseDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const startFrom = diffDays > 25 ? addDays(baseDate, -10) : addDays(today, -30);
  const days = Array.from({ length: 90 }, (_, i) => addDays(startFrom, i));

  const selectedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveDate(selectedDate);
  }, [selectedDate]);

  // Scroll to selected date
  useEffect(() => {
    const timer = setTimeout(() => {
      if (selectedRef.current) {
        selectedRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (todayRef.current) {
        todayRef.current.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [selectedDate]);

  const getSchedulesForDay = (date: Date) => {
    const dateStr = format(date, 'yyyy-MM-dd');
    return schedules
      .filter(s => {
        const fromDateStr = typeof s.fromDate === 'string' ? s.fromDate : format(toDate(s.fromDate), 'yyyy-MM-dd');
        const toDateStr = s.toDate ? (typeof s.toDate === 'string' ? s.toDate : format(toDate(s.toDate), 'yyyy-MM-dd')) : fromDateStr;
        return dateStr >= fromDateStr && dateStr <= toDateStr;
      })
      .sort((a, b) => {
        if (a.isAllDay && !b.isAllDay) return -1;
        if (!a.isAllDay && b.isAllDay) return 1;
        const timeA = a.fromTime || '00:00';
        const timeB = b.fromTime || '00:00';
        return timeA.localeCompare(timeB);
      });
  };

  const getHoliday = (date: Date) => {
    const dateStr = format(date, 'yyyy-MM-dd');
    return MOCK_HOLIDAYS[userProfile.country || 'ID']?.[dateStr];
  };

  return (
    <div className="flex flex-col h-[100dvh] max-w-2xl mx-auto bg-[#1a0b2e] overflow-hidden">
      {/* Header */}
      <div className="p-6 pb-2 pt-[calc(1.5rem+env(safe-area-inset-top))]">
        <div className="flex justify-between items-center">
          <h1 className="text-4xl font-black tracking-tighter text-white leading-none">KEY EVENTS</h1>
          <div className="w-[54px] h-[54px] rounded-full border-2 border-purple-500 overflow-hidden shadow-lg shadow-purple-500/20 flex-shrink-0">
            <img 
              src={userProfile.photoURL || `https://api.dicebear.com/7.x/avataaars/svg?seed=${userProfile.name}`} 
              alt="avatar" 
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
        <div className="flex items-center gap-1 mt-1">
          <p className="text-purple-400 font-bold text-[7px] leading-none uppercase">
            {userProfile.phone || userProfile.email}
          </p>
          <Settings 
            onClick={() => onNavigate('settings')}
            className="w-2 h-2 text-purple-400 cursor-pointer hover:text-white transition-colors" 
          />
        </div>
      </div>

      {/* Table Header */}
      <div className="px-6 py-4 grid grid-cols-[80px_1fr_1fr] gap-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest border-b border-white/5">
        <div>Date</div>
        <div>Time (GMT) / Event</div>
        <div>Location</div>
      </div>

      {/* Scrollable Content */}
      <div 
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto px-4 py-2 space-y-4 custom-scrollbar"
      >
        {days.map((day, idx) => {
          const daySchedules = getSchedulesForDay(day);
          const holiday = getHoliday(day);
          const isToday = isSameDay(day, new Date());
          const isSelected = isSameDay(day, toDate(activeDate));
          
          return (
            <motion.div 
              key={idx}
              ref={isSameDay(day, toDate(selectedDate)) ? selectedRef : (isToday ? todayRef : null)}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: idx * 0.05 }}
              onClick={() => {
                const dateStr = format(day, 'yyyy-MM-dd');
                setActiveDate(dateStr);
                onDateSelect(dateStr);
                onNavigate('daily');
              }}
              className={cn(
                "group relative grid grid-cols-[80px_1fr] gap-4 p-4 rounded-3xl border transition-all cursor-pointer",
                isSelected 
                  ? "bg-purple-600/20 border-purple-500/50 shadow-lg shadow-purple-500/10" 
                  : "bg-white/5 border-white/5 hover:bg-white/10"
              )}
            >
              {/* Date Column */}
              <div className="flex flex-col items-center justify-center border-r border-white/10 pr-4">
                <span className="text-[10px] font-bold text-gray-400 uppercase">{format(day, 'EEEE', { locale: userLocale })}</span>
                <span className="text-2xl font-black leading-none">{format(day, 'dd')}</span>
                <span className="text-[10px] font-bold text-gray-400 uppercase">{format(day, 'MMMM', { locale: userLocale })}</span>
              </div>

              {/* Content Column */}
              <div className="flex flex-col gap-4">
                {holiday && (
                  <div className="flex items-center gap-1 text-[10px] font-bold text-red-400 bg-red-400/10 px-2 py-0.5 rounded-full w-fit">
                    <Info className="w-3 h-3" />
                    {holiday.toUpperCase()}
                  </div>
                )}
                {daySchedules.length > 0 ? (
                  daySchedules.map((s, i) => (
                    <div key={i} className="grid grid-cols-2 gap-4 items-start">
                      {/* Activity */}
                      <div className="relative">
                        <div className="flex items-center gap-2 text-[10px] font-bold text-purple-300">
                          <Clock className="w-3 h-3" />
                          {s.isAllDay ? 'All Day' : `${s.fromTime} - ${s.toTime}`}
                        </div>
                        <div className="text-sm font-bold leading-tight mt-1">{s.activity}</div>
                        <button 
                          onClick={(e) => { e.stopPropagation(); onEdit(s); }}
                          className="absolute -right-2 top-0 p-2 opacity-0 group-hover:opacity-100 transition-opacity text-purple-400 hover:text-white"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      </div>
                      {/* Location */}
                      <div className="flex items-start gap-1 text-[10px] font-medium text-gray-400 pt-5">
                        <MapPin className="w-3 h-3 flex-shrink-0 mt-0.5" />
                        <span className="line-clamp-2">{s.location || 'N/A'}</span>
                      </div>
                    </div>
                  ))
                ) : (
                  !holiday && <div className="text-gray-500 text-xs italic">No events scheduled</div>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Bottom Navigation */}
      <div className="p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] bg-[#1a0b2e]/80 backdrop-blur-xl border-t border-white/5 flex gap-4">
        <button 
          onClick={() => onNavigate('calendar')}
          className="flex-1 bg-blue-900/40 border border-blue-500/30 py-4 rounded-2xl font-bold tracking-widest text-xs hover:bg-blue-800/50 transition-all active:scale-95 flex items-center justify-center gap-2"
        >
          <Calendar className="w-4 h-4" />
          CALENDAR
        </button>
        <button 
          onClick={() => onEdit(null)}
          className="flex-1 bg-blue-900/40 border border-blue-500/30 py-4 rounded-2xl font-bold tracking-widest text-xs hover:bg-blue-800/50 transition-all active:scale-95 flex items-center justify-center gap-2"
        >
          <Plus className="w-4 h-4" />
          INPUT
        </button>
        <button 
          onClick={() => onNavigate('chat')}
          className="flex-1 bg-blue-900/40 border border-blue-500/30 py-4 rounded-2xl font-bold tracking-widest text-xs hover:bg-blue-800/50 transition-all active:scale-95 flex items-center justify-center gap-2"
        >
          <MessageSquare className="w-4 h-4" />
          CHAT
        </button>
      </div>
    </div>
  );
}
