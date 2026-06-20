import React, { useState, useEffect, useRef, useMemo } from "react";
import { 
  Play, RotateCcw, Volume2, Search, CheckCircle2, 
  AlertTriangle, BookOpen, Settings, HelpCircle, 
  FastForward, Award, Check, X, ShieldAlert, Sparkles,
  Bookmark, ChevronRight, Info, Eye
} from "lucide-react";
import { generateRosco, generateOralRosco, ALPHABET, DICTIONARY, ORAL_EXAM_QUESTIONS, PasapalabraWord, DictionaryEntry } from "./vocabulary";

// Web Audio API Sound generator class for offline retro gameplay sound effects
class SoundEffects {
  private ctx: AudioContext | null = null;

  private init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
  }

  playSuccess() {
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.playTone(523.25, "sine", now, 0.08, 0.1); 
    this.playTone(659.25, "sine", now + 0.07, 0.08, 0.1); 
    this.playTone(783.99, "sine", now + 0.14, 0.12, 0.1); 
    this.playTone(1046.50, "sine", now + 0.21, 0.2, 0.12); 
  }

  playError() {
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.playTone(140, "sawtooth", now, 0.35, 0.15, 75);
  }

  playSkip() {
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gainNode = this.ctx.createGain();
    osc.frequency.setValueAtTime(200, now);
    osc.frequency.exponentialRampToValueAtTime(500, now + 0.2);
    gainNode.gain.setValueAtTime(0.08, now);
    gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gainNode);
    gainNode.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playClick() {
    this.init();
    if (!this.ctx) return;
    this.playTone(700, "triangle", this.ctx.currentTime, 0.04, 0.05);
  }

  playTick() {
    this.init();
    if (!this.ctx) return;
    this.playTone(1200, "sine", this.ctx.currentTime, 0.012, 0.02);
  }

  playWin() {
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const melody = [523.25, 659.25, 783.99, 880, 783.99, 1046.50];
    melody.forEach((freq, idx) => {
      this.playTone(freq, "sine", now + idx * 0.13, 0.12, 0.1);
    });
  }

  private playTone(freq: number, type: OscillatorType, start: number, duration: number, volume = 0.1, endFreq?: number) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gainNode = this.ctx.createGain();
    
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
    }
    
    gainNode.gain.setValueAtTime(volume, start);
    gainNode.gain.exponentialRampToValueAtTime(0.001, start + duration);
    
    osc.connect(gainNode);
    gainNode.connect(this.ctx.destination);
    osc.start(start);
    osc.stop(start + duration);
  }
}

const sounds = new SoundEffects();

// Levenshtein distance helper to recognize minor typos and offer educational hints
function getLevenshteinDistance(a: string, b: string): number {
  const tmp: number[][] = [];
  for (let i = 0; i <= a.length; i++) tmp[i] = [i];
  for (let j = 0; j <= b.length; j++) tmp[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      tmp[i][j] = Math.min(
        tmp[i - 1][j] + 1,
        tmp[i][j - 1] + 1,
        tmp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return tmp[a.length][b.length];
}

function cleanString(str: string): string {
  return str
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // strip accents/diacritics
    .replace(/[^a-zñ\s]/g, "")       // preserve only characters, ñ, and space
    .replace(/\s+/g, " ");           // simplify spaces
}

export default function App() {
  // Game state
  const [gameState, setGameState] = useState<"SETUP" | "PLAYING" | "PAUSED" | "RESULTS">("SETUP");
  const [selectedParts, setSelectedParts] = useState<number[]>([]); // empty means all parts
  const [gameMode, setGameMode] = useState<"GUESS_SPANISH" | "GUESS_ARMENIAN">("GUESS_SPANISH");
  const [roscoWords, setRoscoWords] = useState<PasapalabraWord[]>([]);
  const [letterStatuses, setLetterStatuses] = useState<Record<string, "PENDING" | "CORRECT" | "INCORRECT" | "PASAPALABRA">>({});
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [userTypedAnswer, setUserTypedAnswer] = useState<string>("");
  const [timeLeft, setTimeLeft] = useState<number>(1800); // Default 30 minutes (1800 seconds)
  const [initialTimeMax, setInitialTimeMax] = useState<number>(1800); // Default 30 minutes
  
  // Game style decks and option structures
  const [deckType, setDeckType] = useState<"ORAL_EXAM" | "REGULAR_WORDS">("ORAL_EXAM");
  const [answerFormat, setAnswerFormat] = useState<"CHOICE_4" | "FLASHCARD_1">("CHOICE_4");
  const [isFlashcardRevealed, setIsFlashcardRevealed] = useState<boolean>(false);

  // Interactive tools
  const [isClueCardFlipped, setIsClueCardFlipped] = useState<boolean>(false);
  const [selectedReviewWord, setSelectedReviewWord] = useState<PasapalabraWord | null>(null);
  const [isDictionaryTabOpen, setIsDictionaryTabOpen] = useState<boolean>(false);
  
  // Dictionary Tab States
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedPartFilter, setSelectedPartFilter] = useState<number | "all">("all");
  const [favorites, setFavorites] = useState<string[]>([]);

  // Typo safeguard message
  const [typoAlert, setTypoAlert] = useState<string>("");

  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Load favorites from localStorage
  useEffect(() => {
    const saved = localStorage.getItem("pasapalabra_favorites_arm");
    if (saved) {
      try {
        setFavorites(JSON.parse(saved));
      } catch (e) {
        // ignore
      }
    }
  }, []);

  const toggleFavorite = (word: string) => {
    sounds.playClick();
    const next = favorites.includes(word) 
      ? favorites.filter(w => w !== word) 
      : [...favorites, word];
    setFavorites(next);
    localStorage.setItem("pasapalabra_favorites_arm", JSON.stringify(next));
  };

  // Setup options
  const dictionaryPartsCount = 17;

  // Active letter identifier
  const activeLetter = useMemo(() => {
    return ALPHABET[activeIndex];
  }, [activeIndex]);

  // Active word entry
  const activeWord = useMemo((): PasapalabraWord | undefined => {
    return roscoWords[activeIndex];
  }, [roscoWords, activeIndex]);

  // Multiple Choice Options states
  const [currentOptions, setCurrentOptions] = useState<DictionaryEntry[]>([]);
  const [revealedTranslationOptions, setRevealedTranslationOptions] = useState<Record<string, boolean>>({});

  // Generate options for the current active card
  const generateOptionsForActiveWord = (correctWord: PasapalabraWord) => {
    if (!correctWord) return;
    
    const distractors: DictionaryEntry[] = [];
    if (deckType === "ORAL_EXAM") {
      // Correct Spanish answer is in correctWord.spanishAnswer
      const targetSpanishAnswer = correctWord.spanishAnswer || "";
      const otherQuestions = ORAL_EXAM_QUESTIONS.filter(
        q => q.answer.toLowerCase().trim() !== targetSpanishAnswer.toLowerCase().trim()
      );
      
      const shuffled = [...otherQuestions].sort(() => Math.random() - 0.5);
      for (const q of shuffled) {
        if (!distractors.some(d => d.spanish.toLowerCase().trim() === q.answer.toLowerCase().trim())) {
          distractors.push({ spanish: q.answer, armenian: q.answerArm, part: 1 });
        }
        if (distractors.length === 3) break;
      }
      
      const combined: DictionaryEntry[] = [
        { spanish: targetSpanishAnswer, armenian: correctWord.armenianAnswer || "", part: 1 },
        ...distractors
      ];
      const shuffledOptions = combined.sort(() => Math.random() - 0.5);
      setCurrentOptions(shuffledOptions);
    } else {
      const dictionaryWithoutCorrect = DICTIONARY.filter(
        w => w.spanish.toLowerCase().trim() !== correctWord.spanish.toLowerCase().trim()
      );
      
      const shuffledDict = [...dictionaryWithoutCorrect].sort(() => Math.random() - 0.5);
      
      for (let i = 0; i < shuffledDict.length; i++) {
        const entry = shuffledDict[i];
        if (!distractors.some(d => d.spanish.toLowerCase().trim() === entry.spanish.toLowerCase().trim())) {
          distractors.push(entry);
        }
        if (distractors.length === 3) break;
      }
      
      const combined: DictionaryEntry[] = [
        { spanish: correctWord.spanish, armenian: correctWord.armenian, part: correctWord.part },
        ...distractors
      ];
      
      const shuffledOptions = combined.sort(() => Math.random() - 0.5);
      setCurrentOptions(shuffledOptions);
    }
    setRevealedTranslationOptions({}); // Reset revealed translations
  };

  useEffect(() => {
    if (activeWord) {
      generateOptionsForActiveWord(activeWord);
    } else {
      setCurrentOptions([]);
      setRevealedTranslationOptions({});
    }
    setIsFlashcardRevealed(false); // Reset flashcard reveal state
    setIsClueCardFlipped(false); // Reset visual card flip state
  }, [activeWord, deckType]);

  // Timer loop
  useEffect(() => {
    if (gameState === "PLAYING") {
      timerRef.current = setInterval(() => {
        setTimeLeft(prev => {
          if (prev <= 1) {
            clearInterval(timerRef.current!);
            sounds.playError();
            setGameState("RESULTS");
            return 0;
          }
          if (prev < 15) {
            sounds.playTick(); // Tick sounds for final seconds panic mode!
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    }
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [gameState]);

  // Function to speech speak a Spanish word using Web Speech API
  const speakSpanishWord = (word: string) => {
    sounds.playClick();
    if (!window.speechSynthesis) return;
    const utterance = new SpeechSynthesisUtterance(word);
    utterance.lang = "es-ES";
    
    // Attempt to locate a high-quality Spanish native voice
    const voices = window.speechSynthesis.getVoices();
    const esVoice = voices.find(v => v.lang.startsWith("es-ES") || v.lang.startsWith("es"));
    if (esVoice) utterance.voice = esVoice;
    
    window.speechSynthesis.speak(utterance);
  };

  // Accent normalizer to provide high support to user input variations
  const verifyAnswer = () => {
    if (!activeWord) return;
    const target = gameMode === "GUESS_SPANISH" ? activeWord.spanish : activeWord.armenian;
    
    const userClean = cleanString(userTypedAnswer);
    const targetClean = cleanString(target);

    // Some definitions are listed as "a / en", let's match if the user types either of them!
    const targetOptions = targetClean.split("/").map(str => cleanString(str));
    const isCorrect = targetOptions.some(opt => opt === userClean || userClean === targetClean.replace(/\s/g, "") || opt.replace(/\s/g, "") === userClean);

    if (isCorrect) {
      sounds.playSuccess();
      setLetterStatuses(prev => ({ ...prev, [activeLetter]: "CORRECT" }));
      setTypoAlert("");
      moveToNextPending();
    } else {
      // Check for Levenshtein typo alerts to support the student's spelling
      const minDistance = Math.min(...targetOptions.map(opt => getLevenshteinDistance(userClean, opt)));
      if (minDistance <= 2 && userClean.length > 2) {
        sounds.playClick();
        setTypoAlert(`⚠️ Շատ մոտ է (Very close)! Ստուգիր տառերը:`);
        return; // do not penalize immediately, give a second chance
      }

      sounds.playError();
      setLetterStatuses(prev => ({ ...prev, [activeLetter]: "INCORRECT" }));
      setTypoAlert("");
      moveToNextPending();
    }
  };

  const handleSelectOption = (chosen: DictionaryEntry) => {
    if (!activeWord) return;
    
    // The correct Spanish translation/answer to match
    let isCorrect = false;
    if (deckType === "ORAL_EXAM") {
      isCorrect = chosen.spanish.toLowerCase().trim() === (activeWord.spanishAnswer || "").toLowerCase().trim();
    } else {
      isCorrect = chosen.spanish.toLowerCase().trim() === activeWord.spanish.toLowerCase().trim();
    }
    
    if (isCorrect) {
      sounds.playSuccess();
      setLetterStatuses(prev => ({ ...prev, [activeLetter]: "CORRECT" }));
      setTypoAlert("");
      moveToNextPending();
    } else {
      sounds.playError();
      setLetterStatuses(prev => ({ ...prev, [activeLetter]: "INCORRECT" }));
      setTypoAlert("");
      moveToNextPending();
    }
  };

  const toggleOptionTranslation = (optSpanish: string, e: React.MouseEvent) => {
    e.stopPropagation(); // VERY IMPORTANT: so we don't accidentally select the option!
    sounds.playClick();
    setRevealedTranslationOptions(prev => ({
      ...prev,
      [optSpanish]: !prev[optSpanish]
    }));
  };

  const skipWord = () => {
    sounds.playSkip();
    setLetterStatuses(prev => ({ ...prev, [activeLetter]: "PASAPALABRA" }));
    setTypoAlert("");
    moveToNextPending();
  };

  const moveToNextPending = () => {
    setUserTypedAnswer("");
    setIsClueCardFlipped(false);

    // Locate the next index that isn't answered yet ("CORRECT" or "INCORRECT")
    let foundIndex = -1;
    const initialCheck = activeIndex;
    let scan = (initialCheck + 1) % ALPHABET.length;

    while (scan !== initialCheck) {
      const status = letterStatuses[ALPHABET[scan]] || "PENDING";
      if (status === "PENDING" || status === "PASAPALABRA") {
        foundIndex = scan;
        break;
      }
      scan = (scan + 1) % ALPHABET.length;
    }

    if (foundIndex !== -1) {
      setActiveIndex(foundIndex);
    } else {
      // No pending letters left! The user has finished all letters.
      setGameState("RESULTS");
      sounds.playWin();
    }
  };

  // Starts the game
  const startGame = () => {
    sounds.playClick();
    const list = deckType === "ORAL_EXAM" ? generateOralRosco() : generateRosco(selectedParts);
    setRoscoWords(list);
    
    const defaultStatuses: Record<string, "PENDING"> = {};
    ALPHABET.forEach(letter => {
      defaultStatuses[letter] = "PENDING";
    });

    setLetterStatuses(defaultStatuses);
    setActiveIndex(0);
    setUserTypedAnswer("");
    setTimeLeft(initialTimeMax);
    setGameState("PLAYING");
    setTypoAlert("");
    setIsClueCardFlipped(false);
    setIsFlashcardRevealed(false);
  };

  const togglePartSelection = (part: number) => {
    sounds.playClick();
    setSelectedParts(prev => 
      prev.includes(part) ? prev.filter(p => p !== part) : [...prev, part]
    );
  };

  const selectAllParts = () => {
    sounds.playClick();
    setSelectedParts([]);
  };

  // Scoring details
  const scoreStats = useMemo(() => {
    let correct = 0;
    let incorrect = 0;
    let pending = 0;
    let pasapalabra = 0;

    ALPHABET.forEach(letter => {
      const status = letterStatuses[letter] || "PENDING";
      if (status === "CORRECT") correct++;
      else if (status === "INCORRECT") incorrect++;
      else if (status === "PASAPALABRA") pasapalabra++;
      else pending++;
    });

    return { correct, incorrect, pending, pasapalabra };
  }, [letterStatuses]);

  // Dictionary explorer searches
  const filteredDictionary = useMemo(() => {
    return DICTIONARY.filter(entry => {
      const matchesSearch = 
        entry.spanish.toLowerCase().includes(searchTerm.toLowerCase()) ||
        entry.armenian.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesPart = 
        selectedPartFilter === "all" || entry.part === selectedPartFilter;

      return matchesSearch && matchesPart;
    });
  }, [searchTerm, selectedPartFilter]);

  // Radius of the 3D circular Rosco ring
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const radiusOffset = isMobile ? 120 : 185; 

  // Calculate rotation index for the 3D rotating rosco carousel so current index is front
  const cylinderRotationY = activeIndex * (360 / ALPHABET.length);

  return (
    <div className="min-h-screen bg-[#0c0e14] text-slate-100 flex flex-col font-sans selection:bg-blue-600 selection:text-white" id="main_wrapper">
      
      {/* HEADER SECTION */}
      <header className="border-b border-slate-900 bg-slate-900/40 backdrop-blur-md py-4 px-6 sticky top-0 z-40 shadow-sm">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tighter text-blue-500 flex items-center gap-2 uppercase">
                Pasapalabra <span className="text-[#facc15] font-black text-xs px-2 py-0.5 rounded bg-amber-500/10 border border-[#facc15]/30">Rosco</span>
              </h1>
              <p className="text-xs text-slate-500 uppercase tracking-wider font-mono">Իսպաներեն-Հայերեն Բառախաղ / Armenian Edition</p>
            </div>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
            <button
              onClick={() => {
                sounds.playClick();
                setIsDictionaryTabOpen(!isDictionaryTabOpen);
              }}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold tracking-widest uppercase transition-all border ${
                isDictionaryTabOpen 
                  ? "bg-amber-500/10 text-amber-300 border-amber-500/30 shadow-[0_0_10px_rgba(245,158,11,0.05)]"
                  : "bg-slate-900/80 hover:bg-slate-800 text-slate-300 border-slate-850"
              }`}
              id="btn_toggle_dictionary"
            >
              <BookOpen className="w-4 h-4" />
              <span>Բառարան / Dictionary</span>
            </button>

            {gameState === "PLAYING" && (
              <button
                onClick={() => {
                  sounds.playClick();
                  setGameState("PAUSED");
                }}
                className="bg-slate-800/80 hover:bg-slate-700 text-slate-300 px-3 py-2 rounded-lg text-xs font-medium border border-slate-850"
              >
                Դադար (Pause)
              </button>
            )}
          </div>
        </div>
      </header>

      {/* CORE CONTENT LAYOUT */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 relative" id="layout_content">
        
        {/* INTERACTIVE BILINGUAL DICTIONARY STUDY SIDEBAR (OCCUPIES Right column space or overlay) */}
        {isDictionaryTabOpen && (
          <div className="lg:col-span-4 bg-slate-900/90 border border-slate-850 rounded-2xl flex flex-col overflow-hidden h-[calc(100vh-140px)] sticky top-24 z-20 shadow-2xl backdrop-blur-xl transition-all" id="dictionary_sidebar">
            
            <div className="p-4 bg-slate-900/60 border-b border-slate-850 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-blue-500 flex items-center gap-2 text-sm sm:text-base uppercase tracking-tight">
                  <BookOpen className="w-5 h-5 text-blue-500" />
                  <span>Բառարանի Ուսումնասիրում (Explorer)</span>
                </h3>
                <p className="text-[11px] text-slate-500 uppercase tracking-widest font-mono mt-0.5">17 Parts Vocabulary</p>
              </div>
              <button 
                onClick={() => { sounds.playClick(); setIsDictionaryTabOpen(false); }}
                className="text-slate-500 hover:text-white pb-1 pr-1 transition"
                title="Փակել"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Filter controls */}
            <div className="p-3 bg-slate-950/45 border-b border-slate-850 space-y-3">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
                <input
                  type="text"
                  placeholder="Փնտրել հայերեն կամ իսպաներեն..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-slate-950 placeholder-slate-600 text-slate-200 text-xs pl-9 pr-4 py-2.5 rounded-lg border border-slate-900 focus:border-blue-500/50 focus:outline-none transition font-sans"
                />
              </div>

              <div className="flex items-center gap-2">
                <label className="text-[10px] text-slate-500 whitespace-nowrap uppercase tracking-wider font-bold">Մաս (Part):</label>
                <select
                  value={selectedPartFilter}
                  onChange={(e) => {
                    sounds.playClick();
                    setSelectedPartFilter(e.target.value === "all" ? "all" : Number(e.target.value));
                  }}
                  className="w-full bg-slate-950 border border-slate-900 rounded px-2 py-1.5 text-xs text-blue-400 focus:outline-none focus:border-blue-500/50 transition font-sans"
                >
                  <option value="all">Բոլոր Մասերը (All Parts)</option>
                  {Array.from({ length: 17 }).map((_, idx) => (
                    <option key={idx} value={idx + 1}>Մաս {idx + 1}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Search list */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-[#08090d]/30" id="dictionary_scroll">
              <div className="flex justify-between items-center text-[10px] text-slate-500 font-mono pb-1 px-1">
                <span>Գտնված է: {filteredDictionary.length} բառ</span>
                {favorites.length > 0 && <span>⭐ {favorites.length} Favorites</span>}
              </div>

              {filteredDictionary.length === 0 ? (
                <div className="text-center py-12 text-slate-600 text-xs font-mono uppercase tracking-widest">
                  Արդյունք չի գտնվել
                </div>
              ) : (
                filteredDictionary.map((entry, index) => {
                  const isFav = favorites.includes(entry.spanish);
                  return (
                    <div 
                      key={index}
                      className="group bg-slate-900/60 hover:bg-slate-900/95 border border-slate-850/80 rounded-xl p-4 flex flex-col gap-2 transition duration-150 relative"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[#facc15] text-[9px] font-bold bg-amber-500/10 border border-amber-500/10 px-2 py-0.5 rounded uppercase tracking-wider font-mono">
                            Մաս {entry.part}
                          </span>
                          <h4 className="text-base font-extrabold text-white tracking-wide mt-2 select-all flex items-center gap-2 font-sans">
                            <span>{entry.spanish}</span>
                            <button
                              onClick={() => speakSpanishWord(entry.spanish)}
                              className="p-1 rounded bg-slate-950 hover:bg-slate-800 text-blue-400 border border-slate-900 transition"
                              title="Լսել արտասանումը"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          </h4>
                        </div>

                        <button
                          onClick={() => toggleFavorite(entry.spanish)}
                          className="p-1.5 rounded-full text-slate-500 hover:text-amber-400 transition"
                          title="Էջանշել"
                        >
                          <Bookmark className={`w-4 h-4 ${isFav ? "fill-amber-400 text-amber-400" : ""}`} />
                        </button>
                      </div>

                      <div className="border-t border-slate-900 pt-2 text-xs text-slate-350">
                        <span className="text-[10px] text-slate-500 uppercase tracking-wider font-bold block mb-1">Արմենական թարգմանություն:</span>
                        <p className="font-semibold text-slate-200">{entry.armenian}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-3 bg-slate-900/80 border-t border-slate-850 text-center">
              <p className="text-[10px] text-slate-500 font-mono uppercase tracking-wider">Click sound speaker to practice audio pronunciations</p>
            </div>
          </div>
        )}

        {/* MAIN GAME INTERACTIVE LAYOUT ZONE */}
        <div className={`col-span-12 ${isDictionaryTabOpen ? "lg:col-span-8" : "lg:col-span-12"} flex flex-col gap-6`}>
          
          {/* SCREEN 1: GAME CONFIGURATION & SETUP SCREEN */}
          {gameState === "SETUP" && (
            <div className="bg-slate-900/40 rounded-2xl p-6 sm:p-10 border border-slate-850/80 shadow-2xl max-w-2xl mx-auto w-full flex flex-col gap-8 backdrop-blur-md" id="setup_screen">
              
              <div className="text-center space-y-4">
                <span className="text-xs font-bold uppercase tracking-widest text-[#facc15] px-3 py-1 rounded bg-amber-500/10 border border-amber-500/20 font-mono">
                  Get Ready to Play
                </span>
                <h2 className="text-5xl font-black tracking-tighter text-blue-500 uppercase leading-none mt-3">
                  PASA<br className="sm:hidden" />PALABRA
                </h2>
                <p className="text-slate-400 text-sm max-w-md mx-auto font-medium">
                  Պտտիր 3D տառերի անիվը, թարգմանիր բառերը իսպաներենից հայերեն կամ հայերենից իսպաներեն և լրացրու բոլոր 25 տառերը:
                </p>
              </div>

              {/* Settings configuration cards */}
              <div className="space-y-6">
                
                {/* 1. SELECTION OF DECK SOURCE */}
                <div className="space-y-2">
                  <label className="text-[10px] sm:text-xs font-black uppercase tracking-widest text-slate-500 block">
                    1. Հարցերի Աղբյուր (Vocabulary & Deck Source)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      onClick={() => {
                        sounds.playClick();
                        setDeckType("ORAL_EXAM");
                      }}
                      className={`flex flex-col p-4 bg-[#08090d]/60 rounded-xl border text-left transition-all ${
                        deckType === "ORAL_EXAM" 
                          ? "border-blue-500 bg-slate-900/60 shadow-[0_0_15px_rgba(59,130,246,0.1)]" 
                          : "border-slate-850 hover:border-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between w-full mb-1">
                        <span className="font-extrabold text-[#facc15] text-xs uppercase tracking-wider font-mono">🗣️ Oral Exam Deck</span>
                        <div className={`w-4 h-4 rounded flex items-center justify-center ${deckType === "ORAL_EXAM" ? "bg-blue-600 text-white" : "border border-slate-805"}`}>
                          {deckType === "ORAL_EXAM" ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : null}
                        </div>
                      </div>
                      <p className="text-xs text-slate-400 font-medium leading-relaxed font-sans">
                        Բանավոր քննության 50 երկար հարցեր և պատասխաններ թարգմանությամբ (50 long oral questions & answers)
                      </p>
                    </button>

                    <button
                      onClick={() => {
                        sounds.playClick();
                        setDeckType("REGULAR_WORDS");
                      }}
                      className={`flex flex-col p-4 bg-[#08090d]/60 rounded-xl border text-left transition-all ${
                        deckType === "REGULAR_WORDS" 
                          ? "border-blue-500 bg-slate-900/60 shadow-[0_0_15px_rgba(59,130,246,0.1)]" 
                          : "border-slate-850 hover:border-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between w-full mb-1">
                        <span className="font-extrabold text-[#facc15] text-xs uppercase tracking-wider font-mono">📖 Regular Dict (900+ words)</span>
                        <div className={`w-4 h-4 rounded flex items-center justify-center ${deckType === "REGULAR_WORDS" ? "bg-blue-600 text-white" : "border border-slate-805"}`}>
                          {deckType === "REGULAR_WORDS" ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : null}
                        </div>
                      </div>
                      <p className="text-xs text-slate-400 font-medium leading-relaxed font-sans">
                        Իսպաներեն-հայերեն հարուստ բառարան՝ բաժանված 17 ուսումնական մասերի (17 parts vocabulary dictionary)
                      </p>
                    </button>
                  </div>
                </div>

                {/* 2. SPECIFIC ANSWER FORMAT */}
                <div className="space-y-2">
                  <label className="text-[10px] sm:text-xs font-black uppercase tracking-widest text-slate-500 block">
                    2. Պատասխանների Տեսակ (Answer Format)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      onClick={() => {
                        sounds.playClick();
                        setAnswerFormat("CHOICE_4");
                      }}
                      className={`flex flex-col p-4 bg-[#08090d]/60 rounded-xl border text-left transition-all ${
                        answerFormat === "CHOICE_4" 
                          ? "border-blue-500 bg-slate-900/60 shadow-[0_0_15px_rgba(59,130,246,0.1)]" 
                          : "border-slate-850 hover:border-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between w-full mb-1">
                        <span className="font-extrabold text-[#facc15] text-xs uppercase tracking-wider font-mono">🌟 4 Տարբերակներ / Multiple Choice</span>
                        <div className={`w-4 h-4 rounded flex items-center justify-center ${answerFormat === "CHOICE_4" ? "bg-blue-600 text-white" : "border border-slate-805"}`}>
                          {answerFormat === "CHOICE_4" ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : null}
                        </div>
                      </div>
                      <p className="text-xs text-slate-400 font-medium leading-relaxed">
                        Խաղացեք 4 տարբերակներով: Սեղմեք իսպաներեն բառին/պատասխանին՝ հայերեն թարգմանությունը գաղտնի տեսնելու համար:
                      </p>
                    </button>

                    <button
                      onClick={() => {
                        sounds.playClick();
                        setAnswerFormat("FLASHCARD_1");
                      }}
                      className={`flex flex-col p-4 bg-[#08090d]/60 rounded-xl border text-left transition-all ${
                        answerFormat === "FLASHCARD_1" 
                          ? "border-blue-500 bg-slate-900/60 shadow-[0_0_15px_rgba(59,130,246,0.1)]" 
                          : "border-slate-850 hover:border-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between w-full mb-1">
                        <span className="font-extrabold text-[#facc15] text-xs uppercase tracking-wider font-mono">🃏 1 Տարբերակ / Flashcard Mode</span>
                        <div className={`w-4 h-4 rounded flex items-center justify-center ${answerFormat === "FLASHCARD_1" ? "bg-blue-600 text-white" : "border border-slate-805"}`}>
                          {answerFormat === "FLASHCARD_1" ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : null}
                        </div>
                      </div>
                      <p className="text-xs text-slate-400 font-medium leading-relaxed">
                        Մեկ տարբերակով ինքնաստուգման ռեժիմ: Տեսեք հարցը, մտածեք և բացեք ճիշտ պատասխանը:
                      </p>
                    </button>
                  </div>
                </div>

                {/* 3. SPECIFIC TIME SETTING */}
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <label className="text-[10px] sm:text-xs font-black uppercase tracking-widest text-slate-500">
                      3. Ժամանակացույց (Timer Limit)
                    </label>
                    <span className="text-xs text-blue-400 font-mono font-bold tracking-wider">{Math.round(initialTimeMax / 60)} Րոպե ({initialTimeMax}վ)</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      onClick={() => { sounds.playClick(); setInitialTimeMax(180); }}
                      className={`py-2 text-xs font-bold uppercase tracking-wider rounded-lg border transition duration-150 ${initialTimeMax === 180 ? "bg-blue-600/10 border-blue-500 text-blue-400" : "bg-slate-950/55 border-slate-850 text-slate-500 hover:border-slate-800"}`}
                    >
                      3 Min
                    </button>
                    <button
                      onClick={() => { sounds.playClick(); setInitialTimeMax(600); }}
                      className={`py-2 text-xs font-bold uppercase tracking-wider rounded-lg border transition duration-150 ${initialTimeMax === 600 ? "bg-blue-600/10 border-blue-500 text-blue-400" : "bg-slate-950/55 border-slate-850 text-slate-500 hover:border-slate-800"}`}
                    >
                      10 Min
                    </button>
                    <button
                      onClick={() => { sounds.playClick(); setInitialTimeMax(1800); }}
                      className={`py-2 text-xs font-bold uppercase tracking-wider rounded-lg border transition duration-150 ${initialTimeMax === 1800 ? "bg-blue-600/10 border-blue-500 text-blue-400 font-extrabold border-2" : "bg-slate-950/55 border-slate-850 text-slate-500 hover:border-slate-800"}`}
                    >
                      30 Min (Examen) ⭐
                    </button>
                  </div>
                </div>

                {/* 4. SELECTING DICTIONARY PARTS TO LOAD (Only if REGULAR_WORDS is selected) */}
                {deckType === "REGULAR_WORDS" && (
                  <div className="space-y-3 animate-fade-in">
                    <div className="flex justify-between items-center">
                      <label className="text-[10px] sm:text-xs font-black uppercase tracking-widest text-slate-500">
                        4. Բառարանի Մասեր (Review Portions)
                      </label>
                      <button
                        onClick={selectAllParts}
                        className="text-xs text-blue-400 hover:underline font-bold uppercase tracking-wider"
                      >
                        {selectedParts.length === 0 ? "Բոլորն ընտրված են" : "Ընտրել Բոլորը (Select All)"}
                      </button>
                    </div>
                    
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 bg-[#08090d]/60 p-4 rounded-xl border border-slate-850 h-32 overflow-y-auto font-mono">
                      {Array.from({ length: dictionaryPartsCount }).map((_, idx) => {
                        const p = idx + 1;
                        const isSelected = selectedParts.includes(p);
                        return (
                          <button
                            key={p}
                            onClick={() => togglePartSelection(p)}
                            className={`py-2 px-1 text-center rounded-lg text-xs font-mono font-bold border transition ${
                              isSelected 
                                ? "bg-[radial-gradient(circle_at_top,#1a4a9e,#0d2a5e)] border-blue-400 text-white shadow-lg shadow-blue-500/10"
                                : selectedParts.length === 0
                                  ? "bg-slate-900 border-slate-850 text-blue-400 hover:border-slate-850"
                                  : "bg-slate-900/40 border-[#1a1d24] text-slate-600 hover:border-slate-800"
                            }`}
                          >
                            Part {p}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-xs text-slate-500 text-center font-medium italic">
                      {selectedParts.length === 0 
                        ? "Գեներացվելու է 25 տառանոց Rosco ամբողջ բառարանից:" 
                        : `Գեներացվելու է Rosco ընտրված (${selectedParts.join(", ")}) մասերի բառերով:`}
                    </p>
                  </div>
                )}
              </div>

              {/* Start game main trigger button */}
              <button
                onClick={startGame}
                className="w-full py-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-base uppercase tracking-widest shadow-xl shadow-blue-500/10 transition-colors duration-200"
                id="btn_start_game"
              >
                Սկսել Խաղը (Empieza el Rosco)
              </button>
            </div>
          )}

          {/* SCREEN 2: ACTIVE GAME INTERACTIVE VIEW */}
          {(gameState === "PLAYING" || gameState === "PAUSED") && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 relative" id="playing_screen">
              
              {/* LEFT COLUMN PANEL: GAMER STATS & RADIAL TIMER */}
              <div className="lg:col-span-4 flex flex-col md:flex-row lg:flex-col gap-6 justify-between">
                
                {/* Score Stats card */}
                <div className="bg-slate-900/80 border border-slate-855/80 rounded-2xl p-6 w-full flex-1 space-y-4 shadow-lg shadow-black/40">
                  <h3 className="font-extrabold text-[#facc15] text-[10px] uppercase tracking-widest font-mono">
                    Scoreboard metrics
                  </h3>

                  <div className="grid grid-cols-3 gap-2 font-mono">
                    <div className="bg-[#08090d]/60 border border-slate-850 p-3 rounded-xl text-center">
                      <span className="text-[9px] text-green-500 font-bold uppercase tracking-wider block">Correct</span>
                      <span className="text-2xl font-black text-green-500">{scoreStats.correct}</span>
                    </div>

                    <div className="bg-[#08090d]/60 border border-slate-851 p-3 rounded-xl text-center">
                      <span className="text-[9px] text-red-500 font-bold uppercase tracking-wider block">Errors</span>
                      <span className="text-2xl font-black text-red-500">{scoreStats.incorrect}</span>
                    </div>

                    <div className="bg-[#08090d]/60 border border-slate-851 p-3 rounded-xl text-center">
                      <span className="text-[9px] text-yellow-500 font-bold uppercase tracking-wider block">Skips</span>
                      <span className="text-2xl font-black text-yellow-500">{scoreStats.pasapalabra}</span>
                    </div>
                  </div>

                  <div className="border-t border-slate-850/80 pt-4 flex justify-between text-xs items-center font-mono uppercase tracking-wider font-bold">
                    <span className="text-slate-500 font-bold">Remaining:</span>
                    <span className="font-mono font-black text-blue-400 bg-slate-950 px-2.5 py-1 rounded border border-slate-900 text-xs text-center">
                      {scoreStats.pending} / 25
                    </span>
                  </div>

                  <div className="flex justify-between text-xs items-center font-mono uppercase tracking-wider font-bold">
                    <span className="text-slate-500 font-bold">Vocabulary:</span>
                    <span className="font-extrabold text-yellow-500 bg-[#facc15]/5 px-2.5 py-0.5 rounded border border-amber-500/10 text-xs text-center">
                      Part {activeWord?.part}
                    </span>
                  </div>
                </div>

                {/* Radial animated ticking timer */}
                <div className="bg-slate-900/80 border border-slate-855/80 rounded-2xl p-6 w-full flex-1 flex flex-col items-center justify-center gap-4 shadow-lg shadow-black/40">
                  <span className="text-[10px] uppercase tracking-widest text-[#facc15] font-bold font-mono">
                    Countdown Clock
                  </span>

                  <div className="relative w-28 h-28 flex items-center justify-center">
                    {/* Progress Circle background SVG */}
                    <svg className="w-full h-full transform -rotate-90">
                      <circle
                        cx="56"
                        cy="56"
                        r="48"
                        stroke="#1a1c22"
                        strokeWidth="7"
                        fill="transparent"
                      />
                      <circle
                        cx="56"
                        cy="56"
                        r="48"
                        stroke={timeLeft < 25 ? "#ef4444" : timeLeft < 60 ? "#facc15" : "#3b82f6"}
                        strokeWidth="7"
                        fill="transparent"
                        strokeDasharray={2 * Math.PI * 48}
                        strokeDashoffset={2 * Math.PI * 48 * (1 - timeLeft / initialTimeMax)}
                        className="transition-all duration-1000"
                        strokeLinecap="round"
                      />
                    </svg>

                    <span className={`absolute text-3.5xl font-mono font-black tracking-tight ${timeLeft < 25 ? "text-red-400 animate-pulse" : "text-white"}`}>
                      {timeLeft}s
                    </span>
                  </div>

                  <div className="text-[10px] text-slate-500 text-center uppercase tracking-wider font-bold font-mono">
                    {timeLeft < 25 ? "⏳ Panic Mode! Hurry Up!" : "⏱️ Take your time"}
                  </div>
                </div>
              </div>

              {/* CENTER COLUMN PANEL: 2D FLAT ROSCO HUB */}
              <div className="lg:col-span-8 flex flex-col items-center gap-6" id="center_game_hub">
                
                {/* 2D Flat Viewport wrapper */}
                <div className="relative w-full aspect-square max-w-[420px] rounded-3xl bg-[#08090d]/30 border border-slate-850/80 flex items-center justify-center overflow-hidden py-10">
                  
                  {/* Glowing core space behind rosco */}
                  <div className="absolute w-[240px] h-[240px] rounded-full bg-blue-600/5 blur-3xl pointer-events-none" />

                  {/* Circular 2D Layout Container */}
                  <div className="relative w-full h-full flex items-center justify-center" id="rosco_flat_arena">
                    
                    {/* The alphabet bubbles spaced on a pure circle */}
                    {ALPHABET.map((letter, idx) => {
                      const totalLetters = ALPHABET.length;
                      // 'A' at index 0 should be at the very top (which corresponds to 270 degrees)
                      const angleDegrees = (idx * 360) / totalLetters - 90;
                      const angleRadians = (angleDegrees * Math.PI) / 180;
                      
                      // Radius percent from center (50%) is 38%. So positions range from 12% to 88% of container.
                      const radiusPercent = 38;
                      const xPercent = 50 + radiusPercent * Math.cos(angleRadians);
                      const yPercent = 50 + radiusPercent * Math.sin(angleRadians);

                      const status = letterStatuses[letter] || "PENDING";
                      const isActive = idx === activeIndex;

                      let statusClasses = "";
                      let glowStyle: Record<string, string> = {};

                      if (isActive) {
                        statusClasses = "border-[#facc15] text-white scale-120 z-20 bg-[radial-gradient(circle_at_top,#1d4ed8,#1e3a8a)] ring-4 ring-[#facc15]/35 ring-offset-2 ring-offset-slate-950";
                        glowStyle = { boxShadow: "0 0 25px #facc15, 0 4px 15px rgba(0,0,0,0.6)" };
                      } else if (status === "CORRECT") {
                        statusClasses = "bg-[radial-gradient(circle_at_top,#22c55e,#166534)] border-[#4ade80] text-white";
                        glowStyle = { boxShadow: "0 0 15px rgba(34, 197, 94, 0.45)" };
                      } else if (status === "INCORRECT") {
                        statusClasses = "bg-[radial-gradient(circle_at_top,#ef4444,#991b1b)] border-[#f87171] text-white";
                        glowStyle = { boxShadow: "0 0 15px rgba(239, 68, 68, 0.45)" };
                      } else if (status === "PASAPALABRA") {
                        statusClasses = "bg-[radial-gradient(circle_at_top,#eab308,#a16207)] border-[#fde047] text-white";
                        glowStyle = { boxShadow: "0 0 15px rgba(234, 179, 8, 0.45)" };
                      } else {
                        // PENDING
                        statusClasses = "bg-[radial-gradient(circle_at_top,#2563eb,#172554)] border-white/20 text-slate-200 hover:border-white/40";
                        glowStyle = { boxShadow: "0 4px 12px rgba(0,0,0,0.45)" };
                      }

                      return (
                        <div
                          key={letter}
                          onClick={() => {
                            sounds.playClick();
                            if (gameState === "PLAYING") {
                              setActiveIndex(idx);
                              setTypoAlert("");
                              setIsClueCardFlipped(false);
                            }
                          }}
                          className={`absolute w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-mono font-black text-sm sm:text-base border-2 cursor-pointer transition-all duration-200 hover:scale-115 ${statusClasses}`}
                          style={{
                            left: `${xPercent}%`,
                            top: `${yPercent}%`,
                            transform: "translate(-50%, -50%)",
                            ...glowStyle,
                          }}
                          title={`Letter: ${letter} (${status})`}
                        >
                          {letter}
                        </div>
                      );
                    })}

                    {/* central pointer or element */}
                    <div 
                      className="absolute w-24 h-24 rounded-full border border-white/10 bg-[#0f172a]/90 backdrop-blur-xl flex flex-col items-center justify-center cursor-default p-2 text-center shadow-[0_0_40px_rgba(0,0,0,0.55)]"
                      style={{
                        left: "50%",
                        top: "50%",
                        transform: "translate(-50%, -50%)",
                      }}
                    >
                      <span className="text-[10px] font-bold tracking-widest text-[#facc15] font-mono uppercase">Letter</span>
                      <span className="text-4xl font-mono font-black text-white">{activeLetter}</span>
                    </div>

                  </div>
                </div>

                {/* GAME STOPPED CONTAINER COVER */}
                {gameState === "PAUSED" && (
                  <div className="absolute inset-0 bg-[#0c0e14]/95 backdrop-blur-md rounded-2xl z-30 flex flex-col items-center justify-center p-6 gap-4">
                    <ShieldAlert className="w-16 h-16 text-yellow-500 animate-pulse" />
                    <h3 className="text-2xl font-black text-white uppercase tracking-tight">Game Paused</h3>
                    <p className="text-xs text-slate-500 font-mono uppercase tracking-widest text-center">Դադարը թույլ է տալիս հանգստանալ և վերադառնալ:</p>
                    <button
                      onClick={() => {
                        sounds.playClick();
                        setGameState("PLAYING");
                      }}
                      className="px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-550 text-white font-bold uppercase tracking-widest text-xs transition duration-150 shadow-lg shadow-blue-500/20"
                    >
                      Resume Game / Շարունակել
                    </button>
                  </div>
                )}

                {/* CARD FOR ACTIVE CLUE (SUPPORTING CLICK FLIP TO TRANSLATION IN ARMENIAN OR VICE-VERSA!) */}
                <div className="w-full max-w-[500px]" id="clue_section">
                  
                  <div className="flex items-center justify-between mb-2 text-xs">
                    <span className="text-slate-500 font-bold block bg-[#08090d] border border-slate-850 px-3 py-1 rounded-md text-[10px] font-mono uppercase tracking-wider">
                      {activeWord?.isPrefix ? "Empieza por" : "Contiene"} «{activeLetter}»
                    </span>
                    
                    <span className="text-slate-500 italic text-[10px] font-mono uppercase tracking-wider font-bold">
                      💡 Click card to flip
                    </span>
                  </div>

                  {/* Dual Card with 3D Flip transition */}
                  <div 
                    onClick={() => {
                      sounds.playClick();
                      setIsClueCardFlipped(!isClueCardFlipped);
                    }}
                    className="relative h-36 w-full cursor-pointer perspective-1000 mb-4 group"
                  >
                    <div 
                      className="relative w-full h-full text-center transition-transform duration-500 preserve-3d"
                      style={{
                        transform: isClueCardFlipped ? "rotateY(180deg)" : "rotateY(0deg)"
                      }}
                    >
                      {/* FRONT OF THE CARD */}
                      <div className="absolute w-full h-full bg-slate-900 border border-slate-850 rounded-xl p-4 flex flex-col justify-center backface-hidden group-hover:border-slate-800 transition">
                        <span className="text-[10px] text-[#facc15] font-black uppercase tracking-widest block mb-1 font-mono">
                          {deckType === "ORAL_EXAM" ? "🗣️ Բանավոր Քննության Հարց / Oral Question" : "🇪🇸 Իսպաներեն Բառ / Spanish Word"}
                        </span>
                        
                        <p className="text-sm font-black tracking-tight text-white font-sans leading-tight overflow-y-auto max-h-[64px] pr-1">
                          {activeWord?.spanish}
                        </p>

                        <div className="flex justify-center items-center gap-1.5 mt-2 text-[10px] text-blue-400 font-mono font-bold uppercase tracking-wider">
                          <Eye className="w-3.5 h-3.5" />
                          <span>Փակիր/Սեղմիր թարգմանելու համար (Flip for translation)</span>
                        </div>
                      </div>

                      {/* BACK OF THE CARD */}
                      <div 
                        className="absolute w-full h-full bg-[#0a0d14] border border-blue-500/30 rounded-xl p-4 flex flex-col justify-center backface-hidden"
                        style={{
                          transform: "rotateY(180deg)"
                        }}
                      >
                        <span className="text-[10px] text-blue-400 font-black uppercase tracking-widest block mb-1 font-mono">
                          {deckType === "ORAL_EXAM" ? "🇦🇲 Հարցի Թարգմանությունը / Question translation" : "🇦🇲 Հայերեն Թարգմանություն / Armenian Translation"}
                        </span>
                        
                        <p className="text-sm font-extrabold text-[#facc15] font-sans leading-tight overflow-y-auto max-h-[64px] pr-1">
                          {activeWord?.armenian}
                        </p>

                        <p className="text-[9px] text-slate-500 mt-1 italic font-mono font-bold">
                          Letter: <strong className="text-white font-sans normal-case">{activeLetter}</strong> {deckType !== "ORAL_EXAM" && `• Part ${activeWord?.part}`}
                        </p>

                        <span className="text-[8px] text-slate-600 block mt-1 font-mono uppercase tracking-widest">
                          Սեղմիր նորից հետ շրջելու համար (Click to flip back)
                        </span>
                      </div>

                    </div>
                  </div>

                  {/* ACTIVE WORD INTERACTIVE PLAYING BLOCK */}
                  {answerFormat === "FLASHCARD_1" ? (
                    <div className="bg-slate-900 border border-slate-850 p-5 rounded-xl space-y-4 shadow-lg">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider font-mono">
                          Ինքնաստուգման Ռեժիմ (Flashcard mode / 1 Option)
                        </span>
                        {activeWord && (
                          <button
                            onClick={() => {
                              const speakText = deckType === "ORAL_EXAM" ? (activeWord.spanishAnswer || "") : activeWord.spanish;
                              speakSpanishWord(speakText);
                            }}
                            className="flex items-center gap-1.5 px-2 py-1 bg-slate-950 hover:bg-slate-800 text-blue-400 text-[10px] uppercase font-bold tracking-wider rounded border border-slate-900 transition"
                            title="Լսել ճիշտ պատասխանի արտասանումը"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>TTS Play</span>
                          </button>
                        )}
                      </div>

                      {!isFlashcardRevealed ? (
                        <div className="py-8 flex flex-col items-center justify-center gap-4 bg-slate-950/40 rounded-xl border border-dashed border-slate-800/80">
                          <p className="text-xs text-slate-450 text-center max-w-xs font-medium px-4">
                            Մտածեք պատասխանը կան հիշեք այն, ապա սեղմեք ստորև գտնվող կոճակը պատասխանը տեսնելու համար:
                          </p>
                          <button
                            onClick={() => {
                              sounds.playClick();
                              setIsFlashcardRevealed(true);
                            }}
                            className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-widest rounded-lg shadow-lg shadow-blue-500/2 transition cursor-pointer"
                          >
                            👁 Ցույց տալ Պատասխանը
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-4 animate-fade-in text-left">
                          <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-4 space-y-2">
                            <span className="text-[10px] text-emerald-400 font-black uppercase tracking-widest block font-mono">
                              🇪🇸 Ճիշտ Պատասխանը (Spanish Answer)
                            </span>
                            <p className="text-slate-100 text-sm font-extrabold leading-relaxed font-sans max-h-24 overflow-y-auto pr-1">
                              {deckType === "ORAL_EXAM" ? activeWord?.spanishAnswer : activeWord?.spanish}
                            </p>
                          </div>

                          <div className="bg-amber-500/5 border border-amber-500/20 rounded-xl p-4 space-y-2">
                            <span className="text-[10px] text-amber-400 font-black uppercase tracking-widest block font-mono">
                              🇦🇲 Թարգմանությունը (Armenian Answer)
                            </span>
                            <p className="text-[#facc15] text-xs font-semibold leading-relaxed font-sans max-h-24 overflow-y-auto pr-1 font-sans">
                              {deckType === "ORAL_EXAM" ? activeWord?.armenianAnswer : activeWord?.armenian}
                            </p>
                          </div>

                          <div className="grid grid-cols-2 gap-3 pt-2">
                            <button
                              onClick={() => {
                                sounds.playSuccess();
                                setLetterStatuses(prev => ({ ...prev, [activeLetter]: "CORRECT" }));
                                moveToNextPending();
                              }}
                              className="py-3 px-4 rounded-xl bg-green-600 hover:bg-green-500 text-white font-bold text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition duration-150 shadow-lg shadow-green-500/10 cursor-pointer"
                            >
                              ✓ Ճիշտ էր (Correct)
                            </button>
                            <button
                              onClick={() => {
                                sounds.playError();
                                setLetterStatuses(prev => ({ ...prev, [activeLetter]: "INCORRECT" }));
                                moveToNextPending();
                              }}
                              className="py-3 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition duration-150 shadow-lg shadow-red-500/10 cursor-pointer"
                            >
                              ✗ Սխալ էր (Incorrect)
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Action buttons (Pasapalabra / Skip) */}
                      <div className="pt-2 border-t border-slate-850/50">
                        <button
                          onClick={skipWord}
                          className="w-full py-3 px-4 rounded-lg bg-slate-950 hover:bg-slate-900 border border-slate-900 text-slate-400 hover:text-white font-bold text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition duration-150 font-mono cursor-pointer"
                          title="Skip word and put in pasapalabra status"
                        >
                          <FastForward className="w-4 h-4 text-amber-500" />
                          <span>PASAPALABRA (Բաց Թողնել)</span>
                        </button>
                      </div>

                    </div>
                  ) : (
                    // CHOICE_4 4-Options Multiple Choice Mode
                    <div className="bg-slate-900 border border-slate-850 p-5 rounded-xl space-y-4 shadow-lg">
                      
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider font-mono">
                          Ընտրիր ճիշտ տարբերակը (Select the matching answer)
                        </span>
                        {activeWord && (
                          <button
                            onClick={() => {
                              const speakText = deckType === "ORAL_EXAM" ? (activeWord.spanishAnswer || "") : activeWord.spanish;
                              speakSpanishWord(speakText);
                            }}
                            className="flex items-center gap-1.5 px-2 py-1 bg-slate-950 hover:bg-slate-800 text-blue-400 text-[10px] uppercase font-bold tracking-wider rounded border border-slate-900 transition"
                            title="Լսել ճիշտ պատասխանի աուդիոն"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>TTS Audio</span>
                          </button>
                        )}
                      </div>

                      {/* The 4 multiple choice buttons. List structure is ideal for long Spanish answer text! */}
                      <div className="flex flex-col gap-3" id="options_grid">
                        {currentOptions.map((opt, index) => {
                          const isRevealed = !!revealedTranslationOptions[opt.spanish];
                          return (
                            <div
                              key={index}
                              onClick={() => {
                                sounds.playClick();
                                setRevealedTranslationOptions(prev => ({
                                  ...prev,
                                  [opt.spanish]: !prev[opt.spanish]
                                }));
                              }}
                              className="bg-slate-950 hover:bg-slate-900/90 hover:border-blue-500/45 text-left border border-slate-850 rounded-xl p-4 flex flex-col justify-between gap-3 group transition duration-150 relative cursor-pointer"
                            >
                              <div className="space-y-2">
                                <span className="text-xs font-black text-slate-200 tracking-tight block leading-relaxed group-hover:text-white">
                                  {opt.spanish}
                                </span>

                                {/* Revealed translation container */}
                                {isRevealed ? (
                                  <div className="bg-[#0c0e14] border border-blue-500/20 rounded-lg p-2.5 animate-fast-fade">
                                    <span className="text-[10px] text-blue-400 font-mono font-bold uppercase tracking-widest block mb-0.5">
                                      🇦🇲 Հայերեն Թարգմանություն
                                    </span>
                                    <p className="text-xs font-medium text-slate-300 font-sans leading-relaxed">
                                      {opt.armenian}
                                    </p>
                                  </div>
                                ) : (
                                  <span className="text-[9px] text-slate-500 font-bold block uppercase tracking-wider font-mono">
                                    👉 Click message to peek translation / Իմացիր թարգմանությունը
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center justify-between pt-2 border-t border-slate-900">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    sounds.playClick();
                                    setRevealedTranslationOptions(prev => ({
                                      ...prev,
                                      [opt.spanish]: !prev[opt.spanish]
                                    }));
                                  }}
                                  className={`text-[9px] font-bold uppercase flex items-center gap-1 px-2 py-1 rounded cursor-pointer select-none transition-all ${
                                    isRevealed 
                                      ? "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                                      : "bg-slate-900 text-slate-500 hover:text-slate-300 border border-transparent"
                                  }`}
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>{isRevealed ? "Targm. 🇦🇲" : "Peek Translation"}</span>
                                </button>

                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSelectOption(opt);
                                  }}
                                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-extrabold uppercase text-[10px] tracking-widest rounded-lg transition shadow-sm"
                                >
                                  ✓  Ընտրել (Select)
                                </button>
                              </div>

                            </div>
                          );
                        })}
                      </div>

                      {/* Action buttons (Pasapalabra / Skip) */}
                      <div className="pt-2 border-t border-slate-850/50">
                        <button
                          onClick={skipWord}
                          className="w-full py-3 px-4 rounded-lg bg-slate-950 hover:bg-slate-900 border border-slate-900 text-slate-400 hover:text-white font-bold text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition duration-150 font-mono cursor-pointer"
                          title="Skip word and put in pasapalabra status"
                        >
                          <FastForward className="w-4 h-4 text-amber-500" />
                          <span>Pasapalabra (Բաց Թողնել)</span>
                        </button>
                      </div>

                    </div>
                  )}

                </div>
              </div>
            </div>
          )}

          {/* SCREEN 3: RESULTS / HISTORIC SUMMARY IN TRIUMPH CARD */}
          {gameState === "RESULTS" && (
            <div className="bg-slate-900/40 rounded-2xl p-6 sm:p-10 max-w-xl mx-auto w-full text-center space-y-8 backdrop-blur-md border border-slate-850/80 shadow-2xl" id="results_screen">
              
              <div className="w-20 h-20 rounded bg-[radial-gradient(circle_at_top,#2563eb,#172554)] flex items-center justify-center text-white mx-auto shadow-xl shadow-blue-500/10 animate-bounce border-2 border-blue-400">
                <Award className="w-10 h-10 text-[#facc15]" />
              </div>

              <div className="space-y-2">
                <h2 className="text-4xl font-black text-blue-500 uppercase tracking-tighter">Խաղն Ավարտվեց!</h2>
                <p className="text-slate-400 text-xs font-mono uppercase tracking-widest font-bold">¡Felicidades por completar el Rosco!</p>
              </div>

              {/* Stats parameters summary box */}
              <div className="bg-[#08090d]/60 border border-slate-850 rounded-xl p-5 space-y-4">
                
                <h4 className="text-[10px] text-slate-500 uppercase font-black tracking-widest text-center border-b border-slate-900 pb-3 font-mono">
                  Your Statistics & Records
                </h4>

                <div className="grid grid-cols-2 gap-4 font-mono">
                  <div className="bg-slate-900/80 border border-slate-850 p-4 rounded-xl">
                    <span className="text-[10px] text-green-500 font-bold uppercase tracking-wider block">Correct</span>
                    <span className="text-3xl font-black text-green-500">{scoreStats.correct}</span>
                  </div>

                  <div className="bg-slate-900/80 border border-slate-850 p-4 rounded-xl">
                    <span className="text-[10px] text-red-500 font-bold uppercase tracking-wider block">Errors</span>
                    <span className="text-3xl font-black text-red-500">{scoreStats.incorrect}</span>
                  </div>
                </div>

                <div className="flex justify-between items-center text-xs text-slate-400 px-2 font-mono uppercase font-bold tracking-wider pt-2">
                  <span>Skipped Items:</span>
                  <span className="font-extrabold text-yellow-500">{scoreStats.pasapalabra}</span>
                </div>

                <div className="flex justify-between items-center text-xs text-slate-400 px-2 font-mono uppercase font-bold tracking-wider text-left">
                  <span>Time Remaining:</span>
                  <span className="font-extrabold text-blue-400">{timeLeft}s / {initialTimeMax - timeLeft}s used</span>
                </div>

                <div className="flex justify-between items-center text-xs text-slate-400 px-2 font-mono uppercase font-bold tracking-wider text-left">
                  <span>Vocabulary Portions:</span>
                  <span className="font-extrabold text-purple-400">
                    {selectedParts.length === 0 ? "All 17 Parts" : `${selectedParts.length} Parts`}
                  </span>
                </div>
              </div>

              {/* Show dictionary reviews or play again */}
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={() => {
                    sounds.playClick();
                    setIsDictionaryTabOpen(true);
                  }}
                  className="flex-1 py-3.5 px-4 rounded-lg bg-slate-950 hover:bg-slate-900 border border-slate-900 text-[#facc15] font-bold text-xs uppercase tracking-widest transition flex items-center justify-center gap-2 font-mono"
                >
                  <BookOpen className="w-4 h-4 text-[#facc15]" />
                  <span>Բառարանը (Open Vocab)</span>
                </button>

                <button
                  onClick={() => {
                    sounds.playClick();
                    setGameState("SETUP");
                  }}
                  className="flex-1 py-3.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-xs uppercase tracking-widest transition duration-150 flex items-center justify-center gap-2 shadow-lg shadow-blue-500/10 font-mono"
                >
                  <RotateCcw className="w-4 h-4 text-[#facc15]" />
                  <span>Նոր Խաղ (Restart)</span>
                </button>
              </div>

            </div>
          )}

        </div>

      </main>

      {/* FOOTER METADATA CONTROLS */}
      <footer className="bg-slate-950 border-t border-slate-900 py-6 text-center text-xs text-slate-500 mt-auto">
        <div className="max-w-7xl mx-auto px-4 space-y-2">
          <p>
            🛡️ Pasapalabra 3D — Կառուցված է <strong className="text-slate-400">Pure React, CSS HTML 3D perspective transforms & Web Audio sound synth</strong> տեխնոլոգիայով։
          </p>
          <p className="text-[10px] text-slate-600">
            Բոլոր իրավունքները պահպանված են • All dictionary items sourced and verified for Pasapalabra 3D.
          </p>
        </div>
      </footer>

    </div>
  );
}
