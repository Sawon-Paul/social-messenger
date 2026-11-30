// src/app/(main)/calls/page.tsx — Video/Audio calls page
'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Phone, Video, ArrowLeft } from 'lucide-react';
import IncomingCallModal from '@/components/calling/IncomingCallModal';
import { useCallStore } from '@/store/useCallStore';

export default function CallsPage() {
  const [userId, setUserId] = useState<string>('');
  const [userName, setUserName] = useState<string>('');
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const callStore = useCallStore();

  useEffect(() => {
    const getUser = async () => {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        
        if (!user) {
          window.location.href = '/login';
          return;
        }

        setUserId(user.id);

        // Get user profile
        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name, avatar_url')
          .eq('id', user.id)
          .single();

        if (profile) {
          setUserName(profile.full_name);
          setUserAvatar(profile.avatar_url);
        }
      } catch (error) {
        console.error('Error loading user:', error);
      } finally {
        setLoading(false);
      }
    };

    getUser();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-950">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-[#1877f2] border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="mt-4 text-gray-600 dark:text-gray-400">Loading calls...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-gray-950 pt-20 pb-8 px-4">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Calls</h1>
          <p className="text-gray-600 dark:text-gray-400">Your call history</p>
        </div>

        {/* Incoming Call Modal */}
        {callStore.isIncomingCall && userId && userName && (
          <IncomingCallModal
            userId={userId}
            userName={callStore.remoteUserName || 'Caller'}
            userAvatar={userAvatar}
            callType={callStore.callType || 'audio'}
            onAccept={() => callStore.acceptIncomingCall()}
            onReject={() => callStore.rejectIncomingCall()}
          />
        )}

        {/* Active Call Controls */}
        {callStore.status === 'ringing' || callStore.status === 'connecting' || callStore.status === 'connected' ? (
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-lg p-8 mb-6">
            <div className="text-center">
              <div className="w-24 h-24 mx-auto mb-4 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
                <span className="text-3xl font-bold text-white">
                  {(callStore.remoteUserName || 'C').charAt(0).toUpperCase()}
                </span>
              </div>
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
                {callStore.remoteUserName || 'Unknown'}
              </h2>
              <p className="text-gray-600 dark:text-gray-400 mb-6">
                {callStore.status === 'ringing' && 'Calling...'}
                {callStore.status === 'connecting' && 'Connecting...'}
                {callStore.status === 'connected' && 'Connected'}
              </p>
              <div className="flex items-center justify-center gap-4">
                <button
                  onClick={() => callStore.toggleCamera()}
                  className={`p-4 rounded-full ${callStore.isCameraOn ? 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300' : 'bg-red-500 text-white'} hover:opacity-90 transition-colors`}
                >
                  {callStore.callType === 'video' ? (
                    callStore.isCameraOn ? <Video className="w-6 h-6" /> : <Video className="w-6 h-6" />
                  ) : (
                    <Phone className="w-6 h-6" />
                  )}
                </button>
                <button
                  onClick={() => callStore.endCall()}
                  className="p-4 rounded-full bg-red-500 text-white hover:bg-red-600 transition-colors"
                >
                  <Phone className="w-6 h-6" />
                </button>
                <button
                  onClick={() => callStore.toggleMicrophone()}
                  className={`p-4 rounded-full ${callStore.isMicrophoneOn ? 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300' : 'bg-red-500 text-white'} hover:opacity-90 transition-colors`}
                >
                  {callStore.isMicrophoneOn ? <Phone className="w-6 h-6" /> : <Phone className="w-6 h-6" />}
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Call History Placeholder */
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-lg p-12 text-center">
            <Phone className="w-16 h-16 mx-auto text-gray-400 mb-4" />
            <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
              No call history
            </h3>
            <p className="text-gray-600 dark:text-gray-400">
              Your incoming and outgoing calls will appear here.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
