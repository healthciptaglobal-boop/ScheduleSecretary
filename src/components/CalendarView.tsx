import Calendar from 'react-calendar';
import 'react-calendar/dist/Calendar.css';
import { motion } from 'motion/react';
import { ArrowLeft } from 'lucide-react';
import { format } from 'date-fns';

interface CalendarViewProps {
  onBack: () => void;
  onDateSelect: (date: string) => void;
}

export default function CalendarView({ onBack, onDateSelect }: CalendarViewProps) {
  return (
    <div className="min-h-[100dvh] bg-[#1a0b2e] text-white p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] font-sans overflow-y-auto">
      <div className="max-w-md mx-auto space-y-8">
        <div className="flex items-center gap-6">
          <button 
            onClick={onBack} 
            className="p-3 bg-white/5 hover:bg-white/10 rounded-2xl border border-white/10 transition-all active:scale-95 group"
          >
            <ArrowLeft className="w-6 h-6 text-purple-400 group-hover:text-white transition-colors" />
          </button>
          <div className="space-y-1">
            <h1 className="text-4xl font-black tracking-tighter uppercase">2026</h1>
            <p className="text-purple-400 text-[10px] font-bold tracking-widest uppercase">Yearly Overview</p>
          </div>
        </div>

        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-white/5 backdrop-blur-xl rounded-[2rem] shadow-2xl p-6 border border-white/10"
        >
          <Calendar 
            onChange={(value) => {
              if (value instanceof Date) {
                onDateSelect(format(value, 'yyyy-MM-dd'));
              }
            }}
            className="w-full border-none font-bold bg-transparent text-white custom-calendar"
            tileClassName="rounded-xl hover:bg-purple-500/20 transition-all py-4 text-sm"
          />
        </motion.div>

        <div className="text-center text-gray-500 text-[10px] font-bold uppercase tracking-[0.2em] pt-8">
          Select a date to view your schedule
        </div>
      </div>
    </div>
  );
}
