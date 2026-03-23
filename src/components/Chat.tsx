import { useState, useEffect, useRef } from 'react';
import { GoogleGenAI, Type } from '@google/genai';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Send, Loader2, AlertCircle, Calendar } from 'lucide-react';
import { UserProfile, Schedule } from '../types';
import { collection, query, where, getDocs, addDoc, serverTimestamp, doc, getDoc, setDoc, updateDoc, increment } from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';

interface Message {
  role: 'user' | 'model';
  text: string;
}

interface ChatProps {
  userProfile: UserProfile;
  onBack: () => void;
}

export default function Chat({ userProfile, onBack }: ChatProps) {
  const [messages, setMessages] = useState<Message[]>([
    { role: 'model', text: "Hello, I am your personal secretary, how can I help you?" }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [usageError, setUsageError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || loading) return;
    setUsageError(null);

    const today = new Date().toISOString().split('T')[0];
    const usageId = `${userProfile.uid}_${today}`;
    const usageRef = doc(db, 'chat_usage', usageId);

    try {
      setLoading(true);
      
      // Check usage
      const usageSnap = await getDoc(usageRef);
      const currentCount = usageSnap.exists() ? usageSnap.data().count : 0;
      const limit = userProfile.isSubscribed ? 100 : 3;
      const remaining = Math.max(0, limit - currentCount);

      const userMessage = input.trim();
      setInput('');
      setMessages(prev => [...prev, { role: 'user', text: userMessage }]);

      if (currentCount >= limit) {
        // Quota exceeded: Respond with a polite constant message
        setTimeout(() => {
          setMessages(prev => [...prev, { 
            role: 'model', 
            text: "Maaf atas ketidaknyamanannya. Anda telah mencapai batas percakapan harian untuk mode saat ini. Agar dapat terus mengobrol dengan kuota 100 percakapan sehari, silakan berlangganan Mode Pro. Terima kasih atas pengertiannya." 
          }]);
          setLoading(false);
        }, 1000);
        return;
      }

      // Update usage count
      try {
        if (!usageSnap.exists()) {
          await setDoc(usageRef, { 
            userId: userProfile.uid, 
            date: today, 
            count: 1,
            updatedAt: serverTimestamp() 
          });
        } else {
          await updateDoc(usageRef, { 
            count: increment(1),
            updatedAt: serverTimestamp()
          });
        }
      } catch (usageErr) {
        console.error("Failed to update usage count", usageErr);
        // We continue anyway, but maybe inform the user if it's a permission issue
      }

      // Fetch current schedules for context
      let schedules: Schedule[] = [];
      try {
        const q = query(collection(db, 'schedules'), where('userId', '==', userProfile.uid));
        const snap = await getDocs(q);
        schedules = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Schedule));
      } catch (schedErr) {
        console.error("Failed to fetch schedules for context", schedErr);
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        setMessages(prev => [...prev, { 
          role: 'model', 
          text: "Maaf, sistem AI belum terkonfigurasi dengan benar (API Key tidak ditemukan). Silakan hubungi pemilik aplikasi atau periksa pengaturan API Key." 
        }]);
        setLoading(false);
        return;
      }

      const ai = new GoogleGenAI({ apiKey });
      
      const createScheduleTool = {
        functionDeclarations: [
          {
            name: "createSchedule",
            description: "Create a new schedule entry for the user",
            parameters: {
              type: Type.OBJECT,
              properties: {
                activity: { type: Type.STRING, description: "The name of the activity" },
                fromDate: { type: Type.STRING, description: "The date in YYYY-MM-DD format" },
                fromTime: { type: Type.STRING, description: "The start time (e.g. 09:00)" },
                toTime: { type: Type.STRING, description: "The end time (optional)" },
                location: { type: Type.STRING, description: "Location of the activity (optional)" },
                description: { type: Type.STRING, description: "Additional details (optional)" }
              },
              required: ["activity", "fromDate"]
            }
          }
        ]
      };

      const result = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        config: {
          tools: [createScheduleTool],
          systemInstruction: `You are a helpful personal secretary. You have access to the user's schedule and usage info. 
          Current User: ${userProfile.name}
          Today's Date: ${new Date().toLocaleDateString('en-CA')}
          Current Schedules: ${JSON.stringify(schedules)}
          
          Usage Info:
          - Mode: ${userProfile.isSubscribed ? 'Pro' : 'Free'}
          - Daily Limit: ${limit} chats
          - Used Today: ${currentCount + 1} chats (including this one)
          - Remaining: ${remaining - 1} chats
          
          Capabilities:
          1. Answer questions about existing schedules.
          2. Create new schedules using the 'createSchedule' tool.
          3. Inform the user about their remaining quota if they ask.
          
          If the user wants to record or add a schedule, use the 'createSchedule' tool.
          If information is missing (like date or activity), ask the user for it.
          Keep responses concise and professional in the same language as the user's query.
          
          If the user provides a URL, acknowledge it. If you cannot access the content of the URL, politely explain that you can only process text and create schedules for now.`
        },
        contents: [{ role: 'user', parts: [{ text: userMessage }] }]
      });

      // Handle function calls
      const functionCalls = result.functionCalls;
      if (functionCalls && functionCalls.length > 0) {
        for (const call of functionCalls) {
          if (call.name === 'createSchedule') {
            const args = call.args as any;
            try {
              const newSchedule = {
                userId: userProfile.uid,
                activity: args.activity || 'Untitled Activity',
                fromDate: args.fromDate || today,
                toDate: args.fromDate || today,
                fromTime: args.fromTime || '',
                toTime: args.toTime || '',
                location: args.location || '',
                description: args.description || '',
                isAllDay: !args.fromTime,
                createdAt: new Date().toISOString()
              };
              await addDoc(collection(db, 'schedules'), newSchedule);
              
              setMessages(prev => [...prev, { 
                role: 'model', 
                text: `Selesai! Saya telah mencatat jadwal "${args.activity}" pada tanggal ${args.fromDate}${args.fromTime ? ' jam ' + args.fromTime : ''}.` 
              }]);
            } catch (err) {
              console.error("Failed to create schedule via AI", err);
              setMessages(prev => [...prev, { role: 'model', text: "Maaf, saya gagal mencatat jadwal tersebut. Silakan coba lagi." }]);
            }
          }
        }
      } else {
        const responseText = result.text;
        if (responseText) {
          setMessages(prev => [...prev, { role: 'model', text: responseText }]);
        } else {
          setMessages(prev => [...prev, { role: 'model', text: "Maaf, saya tidak dapat memproses permintaan tersebut karena alasan keamanan atau teknis." }]);
        }
      }
    } catch (error: any) {
      console.error("AI Error Details:", error);
      let errorMsg = "Maaf, saya sedang mengalami gangguan teknis. Silakan coba lagi nanti.";
      
      const errorStr = error?.message || String(error);
      
      if (errorStr.includes('permission-denied')) {
        errorMsg = "Kesalahan Sistem: Akses Ditolak (Izin Database). Mohon periksa aturan Firestore.";
      } else if (errorStr.includes('API key')) {
        errorMsg = "Kesalahan Sistem: Masalah pada API Key (Tidak valid atau tidak ditemukan).";
      } else if (errorStr.includes('safety')) {
        errorMsg = "Maaf, pesan Anda tidak dapat diproses karena kebijakan keamanan AI.";
      } else if (errorStr.includes('quota') || errorStr.includes('429')) {
        errorMsg = "Maaf, kuota AI telah habis atau server sedang sibuk. Silakan coba lagi nanti.";
      } else {
        errorMsg = `Gangguan teknis: ${errorStr.substring(0, 100)}`;
      }
      
      setMessages(prev => [...prev, { role: 'model', text: errorMsg }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative h-[100dvh] flex flex-col bg-black overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Background Image */}
      <div className="absolute inset-0 opacity-40">
        <img 
          src="https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&q=80&w=1000" 
          alt="secretary" 
          className="w-full h-full object-cover"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-black/50" />
      </div>

      {/* Header */}
      <div className="relative z-10 p-6 flex items-center gap-4">
        <button onClick={onBack} className="p-2 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h2 className="text-xl font-bold text-white">AI Secretary</h2>
      </div>

      {/* Messages */}
      <div 
        ref={scrollRef}
        className="relative z-10 flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar"
      >
        {usageError && (
          <div className="bg-red-500/20 backdrop-blur-md border border-red-500/50 p-4 rounded-2xl flex items-center gap-3 text-red-200 text-sm mb-4">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <p>{usageError}</p>
          </div>
        )}
        <AnimatePresence initial={false}>
          {messages.map((msg, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div className={`
                max-w-[80%] p-4 rounded-3xl text-sm font-medium shadow-xl backdrop-blur-md
                ${msg.role === 'user' 
                  ? 'bg-blue-500 text-white rounded-tr-none' 
                  : 'bg-white/90 text-black rounded-tl-none'}
              `}>
                {msg.text}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        {loading && (
          <div className="flex justify-start">
            <div className="bg-white/90 p-4 rounded-3xl rounded-tl-none shadow-xl">
              <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
            </div>
          </div>
        )}
      </div>

      {/* Input Area */}
      <div className="relative z-10 p-6 pb-10">
        <div className="bg-white/90 backdrop-blur-xl rounded-full p-2 flex items-center gap-2 shadow-2xl">
          <input 
            type="text" 
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSend()}
            placeholder="Type something..."
            className="flex-1 bg-transparent border-none focus:ring-0 text-black font-medium placeholder:text-gray-400 ml-4"
          />
          <button 
            onClick={handleSend}
            className="p-3 bg-blue-500 text-white rounded-full hover:bg-blue-600 transition-all active:scale-90"
          >
            <Send className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
