import React, { useState, useRef, useEffect } from 'react';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  sendPasswordResetEmail,
  updateProfile,
  signOut
} from 'firebase/auth';
import { doc, updateDoc, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { UserProfile, Schedule } from '../types';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { ArrowLeft, Upload, Check, Loader2 } from 'lucide-react';
import { motion } from 'motion/react';

interface SettingsViewProps {
  userProfile: UserProfile | null;
  schedules: Schedule[];
  onBack: () => void;
  onUpdateProfile: (profile: UserProfile) => void;
}

const COUNTRIES = [
  { code: 'ID', name: 'Indonesia', lang: 'id' },
  { code: 'US', name: 'United States', lang: 'en' },
  { code: 'JP', name: 'Japan', lang: 'ja' },
  { code: 'KR', name: 'South Korea', lang: 'ko' },
  { code: 'MY', name: 'Malaysia', lang: 'ms' },
];

const AVATARS = [
  'https://api.dicebear.com/7.x/avataaars/svg?seed=Felix',
  'https://api.dicebear.com/7.x/avataaars/svg?seed=Aneka',
  'https://api.dicebear.com/7.x/avataaars/svg?seed=Milo',
  'https://api.dicebear.com/7.x/avataaars/svg?seed=Luna',
];

export default function SettingsView({ userProfile, schedules, onBack, onUpdateProfile }: SettingsViewProps) {
  const [loginEmail, setLoginEmail] = useState(userProfile?.email || '');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginAvatar, setLoginAvatar] = useState(userProfile?.photoURL || AVATARS[0]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  
  const loginFileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (userProfile) {
      setLoginEmail(userProfile.email);
      setLoginAvatar(userProfile.photoURL || AVATARS[0]);
    } else {
      setLoginEmail('');
      setLoginAvatar(AVATARS[0]);
    }
  }, [userProfile]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      if (userProfile && loginEmail === userProfile.email) {
        // Update profile if same email and already logged in
        
        // Check if base64 is too long for Firestore (1MB limit)
        if (loginAvatar.startsWith('data:') && loginAvatar.length > 800000) {
          setMessage({ text: 'Photo is too large. Please choose a smaller image.', type: 'error' });
          setLoading(false);
          return;
        }

        await updateDoc(doc(db, 'users', userProfile.uid), {
          photoURL: loginAvatar
        });
        
        if (auth.currentUser) {
          // Only update Auth profile if it's a standard URL (not base64)
          // because Firebase Auth has a strict length limit for photoURL
          if (!loginAvatar.startsWith('data:')) {
            await updateProfile(auth.currentUser, { photoURL: loginAvatar });
          }
        }
        onUpdateProfile({ ...userProfile, photoURL: loginAvatar });
        setMessage({ text: 'Profile updated successfully!', type: 'success' });
      } else {
        // If switching account, sign out first to ensure clean state
        if (userProfile) {
          await signOut(auth);
        }
        // Perform login (new login or switch account)
        await signInWithEmailAndPassword(auth, loginEmail, loginPassword);
        setMessage({ text: 'Logged in successfully!', type: 'success' });
        // Note: App.tsx will handle the view transition via onAuthStateChanged
      }
    } catch (error: any) {
      setMessage({ text: error.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      // App.tsx will handle the view transition via onAuthStateChanged
    } catch (error: any) {
      setMessage({ text: error.message, type: 'error' });
    }
  };

  const handleUpgrade = async () => {
    if (!userProfile) {
      setMessage({ text: 'Please login first to upgrade.', type: 'error' });
      return;
    }
    setLoading(true);
    try {
      // Simulate payment redirect
      window.open('https://play.google.com/store/paymentmethods', '_blank');
      
      // In a real app, we would wait for payment confirmation
      // For now, we'll just update the profile to subscribed
      const updatedProfile = { ...userProfile, isSubscribed: true };
      await updateDoc(doc(db, 'users', userProfile.uid), { isSubscribed: true });
      onUpdateProfile(updatedProfile);
      setMessage({ text: 'Successfully upgraded to Subscribe Mode Pro!', type: 'success' });
    } catch (error: any) {
      setMessage({ text: error.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!loginEmail) {
      setMessage({ text: 'Please enter your email first.', type: 'error' });
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      await sendPasswordResetEmail(auth, loginEmail);
      setMessage({ text: 'Password reset email sent! Please check your inbox and spam folder.', type: 'success' });
    } catch (error: any) {
      setMessage({ text: error.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 400;
          const MAX_HEIGHT = 400;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_WIDTH) {
              height *= MAX_WIDTH / width;
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width *= MAX_HEIGHT / height;
              height = MAX_HEIGHT;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, width, height);
          
          // Compress to JPEG with 0.7 quality
          const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
          setLoginAvatar(dataUrl);
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    }
  };

  const handleDownload = async () => {
    if (!userProfile?.isSubscribed) {
      setMessage({ text: 'Download Schedule is only available in Subscribe Mode Pro.', type: 'error' });
      return;
    }

    if (!schedules || schedules.length === 0) {
      setMessage({ text: 'No schedules found to download.', type: 'error' });
      return;
    }

    try {
      // Generate CSV
      const headers = ['Date', 'From Time', 'To Time', 'Activity', 'Location', 'Description', 'Expenses', 'Income'];
      const rows = schedules.map(s => [
        s.fromDate,
        s.fromTime || '',
        s.toTime || '',
        s.activity,
        s.location || '',
        s.description || '',
        s.expenses || 0,
        s.income || 0
      ]);

      const csvContent = [
        headers.join(','),
        ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `schedule_${userProfile.name.replace(/\s+/g, '_') || 'user'}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setMessage({ 
        text: 'Schedule downloaded! Data has been prepared in CSV format (compatible with Google Sheets).', 
        type: 'success' 
      });
    } catch (error: any) {
      setMessage({ text: 'Failed to generate download: ' + error.message, type: 'error' });
    }
  };

  return (
    <div className="min-h-[100dvh] bg-white text-black p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] font-sans overflow-y-auto">
      <div className="max-w-md mx-auto space-y-6">
        <button onClick={onBack} className="p-2 -ml-2 hover:bg-gray-100 rounded-full transition-colors">
          <ArrowLeft className="w-6 h-6" />
        </button>

        <h1 className="text-3xl font-bold">Settings</h1>

        <div className="text-sm text-gray-700 space-y-2 leading-relaxed">
          <p>In Mode Free, you can input schedules and use the chatbot once per day.</p>
          <p>In Subscribe Mode Pro, you can input schedules, upload documents/tickets/invitations/locations, download schedules, and use the chatbot up to 100 times per day.</p>
        </div>

        {message && (
          <div className={`p-3 rounded-lg text-sm font-medium ${message.type === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
            {message.text}
          </div>
        )}

        {/* Login Section */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-green-700">{userProfile ? 'Profile' : 'Login'}</h2>
          <form onSubmit={handleLogin} className="space-y-3">
            <div className="grid grid-cols-[80px_1fr] items-center gap-2">
              <label className="text-green-700 font-medium">Email</label>
              <div className="flex items-center gap-2">
                <span>:</span>
                <input 
                  type="email" 
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="flex-1 border-b border-gray-300 focus:border-green-700 outline-none py-1 text-base"
                />
              </div>
            </div>
            {!userProfile && (
              <div className="grid grid-cols-[80px_1fr] items-center gap-2">
                <label className="text-green-700 font-medium">Password</label>
                <div className="flex items-center gap-2">
                  <span>:</span>
                  <input 
                    type="password" 
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="flex-1 border-b border-gray-300 focus:border-green-700 outline-none py-1 text-base"
                  />
                </div>
              </div>
            )}
            
            {/* Avatar Selection in Login/Profile Section */}
            <div className="grid grid-cols-[80px_1fr] items-start gap-2">
              <label className="text-green-700 font-medium">Avatar</label>
              <div className="flex items-start gap-2">
                <span>:</span>
                <div className="flex-1 space-y-2">
                  <div className="flex gap-2 flex-wrap">
                    {AVATARS.map((url, i) => (
                      <button 
                        key={i}
                        type="button"
                        onClick={() => setLoginAvatar(url)}
                        className={`w-10 h-10 rounded-full border-2 transition-all ${loginAvatar === url ? 'border-green-500 scale-110' : 'border-transparent'}`}
                      >
                        <img src={url} alt="avatar" className="w-full h-full rounded-full" />
                      </button>
                    ))}
                    <button 
                      type="button"
                      onClick={() => loginFileInputRef.current?.click()}
                      className="w-10 h-10 rounded-full border-2 border-dashed border-gray-300 flex items-center justify-center hover:border-green-500"
                    >
                      <Upload className="w-4 h-4 text-gray-400" />
                    </button>
                    <input 
                      ref={loginFileInputRef}
                      type="file" 
                      accept="image/*" 
                      className="hidden" 
                      onChange={(e) => handleFileUpload(e)}
                    />
                  </div>
                  {loginAvatar.startsWith('data:') && (
                    <div className="text-[10px] text-green-500 font-bold">Custom photo selected</div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-between items-center pt-2">
              {!userProfile ? (
                <button 
                  type="button"
                  onClick={handleForgotPassword}
                  disabled={loading}
                  className="border border-black px-4 py-1 text-sm text-green-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Forgot password
                </button>
              ) : (
                <div /> // Spacer
              )}
              <button 
                type="submit"
                disabled={loading}
                className="bg-green-100 border border-black px-8 py-1 font-bold text-green-700 hover:bg-green-200 disabled:opacity-50"
              >
                {userProfile ? 'UPDATE' : 'SUBMIT'}
              </button>
            </div>
          </form>
        </section>

        {userProfile && !userProfile.isSubscribed && (
          <button 
            onClick={handleUpgrade}
            disabled={loading}
            className="w-full bg-blue-600 text-white border-2 border-black py-3 font-black uppercase shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none transition-all flex items-center justify-center gap-2"
          >
            UPGRADE TO SUBSCRIBE MODE PRO (IDR 15,000 / month)
          </button>
        )}

        {userProfile && userProfile.isSubscribed && (
          <div className="w-full bg-green-100 border-2 border-green-500 py-3 text-center font-black uppercase text-green-700 rounded-lg">
            SUBSCRIBE MODE PRO ACTIVE
          </div>
        )}

        <button 
          onClick={handleDownload}
          disabled={loading}
          className="w-full bg-yellow-300 border border-black py-2 font-bold hover:bg-yellow-400 transition-colors flex items-center justify-center gap-2"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          DOWNLOAD SCHEDULE
        </button>

        {userProfile && (
          <button 
            onClick={handleLogout}
            className="w-full bg-red-500 text-white border border-black py-2 font-bold hover:bg-red-600 transition-colors"
          >
            Logout
          </button>
        )}
      </div>
    </div>
  );
}
