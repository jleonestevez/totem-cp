import { useState } from "react";
import { Delete, CornerDownLeft, ArrowBigUp } from "lucide-react";

type VirtualKeyboardProps = {
  onKeyPress: (char: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  onEnter: () => void;
  enterLabel?: string;
  disabled?: boolean;
};

const ROW_NUMBERS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];

const LETTERS_ROW_1 = ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"];
const LETTERS_ROW_2 = ["a", "s", "d", "f", "g", "h", "j", "k", "l", "ñ"];
const LETTERS_ROW_3 = ["z", "x", "c", "v", "b", "n", "m"];

const SYMBOLS_ROW_1 = ["!", "@", "#", "$", "%", "^", "&", "*", "(", ")"];
const SYMBOLS_ROW_2 = ["-", "_", "=", "+", "[", "]", "{", "}", "/", "\\"];
const SYMBOLS_ROW_3 = [";", ":", "'", '"', ",", ".", "<", ">", "?"];

const KEY_BASE =
  "h-10 md:h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 active:bg-primary active:text-black border border-white/10 text-white font-bold text-base md:text-lg transition active:scale-95 flex items-center justify-center select-none shadow-sm disabled:opacity-50 disabled:pointer-events-none";

export const VirtualKeyboard = ({
  onKeyPress,
  onBackspace,
  onClear,
  onEnter,
  enterLabel = "Entrar",
  disabled = false,
}: VirtualKeyboardProps) => {
  const [isUpper, setIsUpper] = useState(false);
  const [isSymbols, setIsSymbols] = useState(false);

  const preventFocusLoss = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
  };

  const handleChar = (char: string) => {
    if (disabled) return;
    onKeyPress(char);
  };

  const renderCharRow = (chars: string[]) =>
    chars.map((rawChar) => {
      const displayChar = !isSymbols && isUpper ? rawChar.toUpperCase() : rawChar;
      return (
        <button
          key={rawChar}
          type="button"
          disabled={disabled}
          onMouseDown={preventFocusLoss}
          onClick={() => handleChar(displayChar)}
          className={`${KEY_BASE} flex-1 min-w-0`}
        >
          {displayChar}
        </button>
      );
    });

  return (
    <div
      className="w-full max-w-[920px] bg-zinc-900/95 border border-white/10 rounded-2xl p-2.5 shadow-[0_20px_50px_rgba(0,0,0,0.7)] flex flex-col gap-1.5 select-none"
      onMouseDown={preventFocusLoss}
    >
      {/* Fila 1: Números */}
      <div className="flex gap-1.5 w-full">
        {ROW_NUMBERS.map((num) => (
          <button
            key={num}
            type="button"
            disabled={disabled}
            onMouseDown={preventFocusLoss}
            onClick={() => handleChar(num)}
            className={`${KEY_BASE} flex-1 min-w-0 bg-zinc-800/80 text-white/90`}
          >
            {num}
          </button>
        ))}
      </div>

      {/* Fila 2 */}
      <div className="flex gap-1.5 w-full">
        {renderCharRow(isSymbols ? SYMBOLS_ROW_1 : LETTERS_ROW_1)}
      </div>

      {/* Fila 3 */}
      <div className="flex gap-1.5 w-full">
        {renderCharRow(isSymbols ? SYMBOLS_ROW_2 : LETTERS_ROW_2)}
      </div>

      {/* Fila 4 */}
      <div className="flex gap-1.5 w-full">
        {isSymbols ? (
          <button
            type="button"
            disabled={disabled}
            onMouseDown={preventFocusLoss}
            onClick={() => setIsSymbols(false)}
            className={`${KEY_BASE} px-3 min-w-[74px] text-xs md:text-sm bg-zinc-700/80`}
          >
            ABC
          </button>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onMouseDown={preventFocusLoss}
            onClick={() => setIsUpper((prev) => !prev)}
            className={`${KEY_BASE} px-3 min-w-[74px] gap-1 text-xs md:text-sm ${
              isUpper ? "bg-primary text-black border-primary" : "bg-zinc-700/80"
            }`}
            aria-label="Mayúsculas"
          >
            <ArrowBigUp className="h-4 w-4" />
            <span>Mayús</span>
          </button>
        )}

        {renderCharRow(isSymbols ? SYMBOLS_ROW_3 : LETTERS_ROW_3)}

        <button
          type="button"
          disabled={disabled}
          onMouseDown={preventFocusLoss}
          onClick={onBackspace}
          className={`${KEY_BASE} px-3 min-w-[74px] bg-zinc-700/80`}
          aria-label="Borrar"
        >
          <Delete className="h-5 w-5" />
        </button>
      </div>

      {/* Fila 5: Controles y accesos rápidos de correo/contraseña */}
      <div className="flex gap-1.5 w-full">
        <button
          type="button"
          disabled={disabled}
          onMouseDown={preventFocusLoss}
          onClick={() => setIsSymbols((prev) => !prev)}
          className={`${KEY_BASE} px-3 min-w-[74px] text-xs md:text-sm bg-zinc-700/80`}
        >
          {isSymbols ? "ABC" : "?123"}
        </button>
        <button
          type="button"
          disabled={disabled}
          onMouseDown={preventFocusLoss}
          onClick={() => handleChar("@")}
          className={`${KEY_BASE} w-12 md:w-14`}
        >
          @
        </button>
        <button
          type="button"
          disabled={disabled}
          onMouseDown={preventFocusLoss}
          onClick={() => handleChar(".")}
          className={`${KEY_BASE} w-12 md:w-14`}
        >
          .
        </button>
        <button
          type="button"
          disabled={disabled}
          onMouseDown={preventFocusLoss}
          onClick={() => handleChar(" ")}
          className={`${KEY_BASE} flex-1 text-xs md:text-sm text-white/70`}
        >
          Espacio
        </button>
        <button
          type="button"
          disabled={disabled}
          onMouseDown={preventFocusLoss}
          onClick={() => handleChar("-")}
          className={`${KEY_BASE} w-12 md:w-14`}
        >
          -
        </button>
        <button
          type="button"
          disabled={disabled}
          onMouseDown={preventFocusLoss}
          onClick={() => handleChar("_")}
          className={`${KEY_BASE} w-12 md:w-14`}
        >
          _
        </button>
        <button
          type="button"
          disabled={disabled}
          onMouseDown={preventFocusLoss}
          onClick={onClear}
          className={`${KEY_BASE} px-3 min-w-[82px] text-xs md:text-sm bg-zinc-700/80`}
        >
          Limpiar
        </button>
        <button
          type="button"
          disabled={disabled}
          onMouseDown={preventFocusLoss}
          onClick={onEnter}
          className="h-10 md:h-11 px-4 min-w-[110px] rounded-xl bg-primary hover:bg-primary/90 active:scale-95 text-black font-black text-xs md:text-sm uppercase tracking-wider flex items-center justify-center gap-1.5 select-none shadow-md transition disabled:opacity-50 disabled:pointer-events-none"
        >
          <CornerDownLeft className="h-4 w-4" />
          <span>{enterLabel}</span>
        </button>
      </div>
    </div>
  );
};
