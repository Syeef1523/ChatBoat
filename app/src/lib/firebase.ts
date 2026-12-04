import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';

export const firebaseConfig = {
  apiKey: 'AIzaSyAhNIZCbSOeuZrPfbbxTpZNJswNOfBdDpk',
  authDomain: 'chatboat-official.firebaseapp.com',
  databaseURL: 'https://chatboat-official-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'chatboat-official',
  storageBucket: 'chatboat-official.firebasestorage.app',
  messagingSenderId: '826417802067',
  appId: '1:826417802067:web:1552f11450f7056c254fa6',
};

export const firebaseApp: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const firebaseAuth: Auth = getAuth(firebaseApp);
export const rtdb: Database = getDatabase(firebaseApp);
