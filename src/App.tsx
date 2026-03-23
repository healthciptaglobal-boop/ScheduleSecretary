import { useState, useEffect } from 'react';
import { onAuthStateChanged, User, signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, signInWithGoogle } from './firebase';
import { ViewType, UserProfile, Schedule } from './types';
import Home from './components/Home';
import InputForm from './components/InputForm';
import CalendarView from './components/CalendarView';
import Chat from './components/Chat';
import Onboarding from './components/Onboarding';
import DailySchedule from './components/DailySchedule';
import SettingsView from './components/SettingsView';
import { Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { collection, query, where, onSnapshot, orderBy } from 'firebase/firestore';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ViewType>('onboarding');
  const [editingSchedule, setEditingSchedule] = useState<Schedule | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [sharedData, setSharedData] = useState<any>(null);

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'schedules'),
      where('userId', '==', user.uid),
      orderBy('fromDate', 'asc')
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setSchedules(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Schedule)));
    });
    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    const checkSharedData = async () => {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.has('shared')) {
        try {
          const response = await fetch('/api/shared-data');
          const data = await response.json();
          if (data) {
            setSharedData(data);
            // Clear the shared parameter from URL
            window.history.replaceState({}, document.title, window.location.pathname);
          }
        } catch (error) {
          console.error("Error fetching shared data:", error);
        }
      }
    };
    checkSharedData();
  }, []);

  useEffect(() => {
    if (userProfile && sharedData) {
      // Process shared data into a schedule object
      const newSchedule: Partial<Schedule> = {
        userId: userProfile.uid,
        fromDate: new Date().toISOString().split('T')[0],
        activity: sharedData.title || sharedData.text || 'Shared Activity',
        description: sharedData.text || '',
        location: sharedData.url || '',
        files: sharedData.files?.map((f: any) => ({
          name: f.name,
          url: `data:${f.mimeType};base64,${f.data}`,
          type: f.mimeType
        })) || []
      };

      // Special handling for Google Maps
      if (sharedData.url?.includes('google.com/maps') || sharedData.text?.includes('google.com/maps') || sharedData.url?.includes('maps.app.goo.gl')) {
        const fullText = `${sharedData.title || ''} ${sharedData.text || ''} ${sharedData.url || ''}`;
        newSchedule.location = fullText.trim();
        
        // Try to extract a cleaner name if possible
        const mapsMatch = fullText.match(/https:\/\/www\.google\.com\/maps\/place\/([^/@]+)/);
        if (mapsMatch && mapsMatch[1]) {
          newSchedule.activity = decodeURIComponent(mapsMatch[1].replace(/\+/g, ' '));
        }
      }

      setEditingSchedule(newSchedule as Schedule);
      setView('input');
      setSharedData(null); // Clear so it doesn't trigger again
    }
  }, [userProfile, sharedData]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setUser(firebaseUser);
        const docRef = doc(db, 'users', firebaseUser.uid);
        const docSnap = await getDoc(docRef);
        
        if (docSnap.exists()) {
          setUserProfile(docSnap.data() as UserProfile);
          setView('home');
        } else {
          // New user, stay on onboarding or show profile setup
          setView('onboarding');
        }
      } else {
        setUser(null);
        setUserProfile(null);
        setView('onboarding');
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    try {
      const firebaseUser = await signInWithGoogle();
      if (firebaseUser) {
        const docRef = doc(db, 'users', firebaseUser.uid);
        const docSnap = await getDoc(docRef);
        
        if (!docSnap.exists()) {
          const profile: UserProfile = {
            uid: firebaseUser.uid,
            name: firebaseUser.displayName || '',
            email: firebaseUser.email || '',
            isSubscribed: false,
          };
          await setDoc(doc(db, 'users', firebaseUser.uid), profile);
          setUserProfile(profile);
        }
        setView('home');
      }
    } catch (error) {
      console.error("Login failed", error);
    }
  };

  const handleEmailLogin = async (email: string, pass: string, isSignUp: boolean = false) => {
    try {
      let firebaseUser: User;
      if (isSignUp) {
        const result = await createUserWithEmailAndPassword(auth, email, pass);
        firebaseUser = result.user;
      } else {
        const result = await signInWithEmailAndPassword(auth, email, pass);
        firebaseUser = result.user;
      }

      if (firebaseUser) {
        const docRef = doc(db, 'users', firebaseUser.uid);
        const docSnap = await getDoc(docRef);
        
        if (!docSnap.exists()) {
          const profile: UserProfile = {
            uid: firebaseUser.uid,
            name: email.split('@')[0],
            email: email,
            isSubscribed: false,
          };
          await setDoc(doc(db, 'users', firebaseUser.uid), profile);
          setUserProfile(profile);
        }
        setView('home');
      }
    } catch (error: any) {
      // Don't log common user errors as "failures" to avoid confusion
      const commonErrors = ['auth/invalid-credential', 'auth/email-already-in-use', 'auth/weak-password', 'auth/user-not-found', 'auth/wrong-password'];
      if (!commonErrors.includes(error.code)) {
        console.error("Email auth failed", error);
      }
      throw error;
    }
  };

  const navigateToInput = (schedule: Schedule | null = null) => {
    setEditingSchedule(schedule);
    setView('input');
  };

  const navigateToHome = (date?: string) => {
    if (date) setSelectedDate(date);
    setEditingSchedule(null);
    setView('home');
  };

  if (loading) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[#1a0b2e]">
        <Loader2 className="h-12 w-12 animate-spin text-purple-400" />
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#1a0b2e] text-white font-sans selection:bg-purple-500/30 overflow-x-hidden">
      <div className="max-w-2xl mx-auto min-h-[100dvh] flex flex-col relative">
        {view === 'onboarding' && <Onboarding onLogin={handleLogin} onEmailLogin={handleEmailLogin} />}
      {view === 'home' && userProfile && (
        <Home 
          userProfile={userProfile} 
          selectedDate={selectedDate}
          onNavigate={setView} 
          onEdit={navigateToInput}
          onDateSelect={(date) => {
            setSelectedDate(date);
          }}
        />
      )}
      {view === 'daily' && (
        <DailySchedule 
          date={selectedDate}
          schedules={schedules.filter(s => {
            const fromDateStr = typeof s.fromDate === 'string' ? s.fromDate : format(new Date(s.fromDate), 'yyyy-MM-dd');
            const toDateStr = s.toDate ? (typeof s.toDate === 'string' ? s.toDate : format(new Date(s.toDate), 'yyyy-MM-dd')) : fromDateStr;
            return selectedDate >= fromDateStr && selectedDate <= toDateStr;
          })}
          onBack={navigateToHome}
          onEdit={navigateToInput}
          onAdd={() => navigateToInput()}
        />
      )}
      {view === 'input' && userProfile && (
        <InputForm 
          userProfile={userProfile} 
          initialData={editingSchedule} 
          onBack={navigateToHome} 
        />
      )}
      {view === 'calendar' && (
        <CalendarView 
          onBack={navigateToHome} 
          onDateSelect={navigateToHome}
        />
      )}
      {view === 'chat' && userProfile && (
        <Chat 
          userProfile={userProfile} 
          onBack={navigateToHome} 
        />
      )}
      {view === 'settings' && (
        <SettingsView 
          userProfile={userProfile}
          schedules={schedules}
          onBack={navigateToHome}
          onUpdateProfile={(profile) => {
            setUserProfile(profile);
            navigateToHome();
          }}
        />
      )}
      </div>
    </div>
  );
}
