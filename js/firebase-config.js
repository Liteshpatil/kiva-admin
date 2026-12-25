
// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyDgxU7jzFTBfghaW1BNq2VyHjNI0n_rlXU",
  authDomain: "kiva-6c9c3.firebaseapp.com",
  projectId: "kiva-6c9c3",
  storageBucket: "kiva-6c9c3.firebasestorage.app",
  messagingSenderId: "1059631359726",
  appId: "1:1059631359726:web:b38e119e0886bc027c75ff",
  measurementId: "G-0CQH4YMM3H"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
