// --- STATE VARIABLES ---
// Store the current expression string typed by the user (default: '0')
let currentInput = '0';
// Track if the screen should reset/clear on the next key press (e.g., right after pressing '=')
let shouldResetScreen = false;
// Track whether the synthesized haptic sound feedback is enabled
let soundEnabled = true;
// Track if trigonometry calculations use radians (true) or degrees (false)
let isRadianMode = true;
// Initialize the Web Audio context variable as null (will lazy-load on user gesture)
let audioCtx = null;

// --- DOM ELEMENT REFERENCES ---
// Reference to the main screen element displaying the current input or result
const screenInput = document.getElementById('screen-input');
// Reference to the secondary display showing the formula history
const screenExpression = document.getElementById('screen-expression');
// Reference to the badge element indicating RAD or DEG mode
const screenMode = document.getElementById('screen-mode');
// Reference to the sound toggle button container
const soundToggleBtn = document.getElementById('sound-toggle');
// Reference to the "sound on" icon inside the toggle button
const soundOnIcon = soundToggleBtn.querySelector('.sound-on');
// Reference to the "sound off" icon inside the toggle button
const soundOffIcon = soundToggleBtn.querySelector('.sound-off');
// Reference to the container of all calculator keys to enable event delegation
const buttonsContainer = document.querySelector('.grid');

// --- DISPLAY & MODE CONTROLLER FUNCTIONS ---
// Updates the text inside the input display and resizes its font dynamically to prevent overflow
function updateInputDisplay(val) {
  // Use the provided value or fallback to '0' if empty
  const displayVal = val || '0';
  // Assign the value to the element's text content
  screenInput.textContent = displayVal;
  
  // If the length of the string exceeds 24 characters, apply a very small text size (text-[15px])
  if (displayVal.length > 24) {
    screenInput.className = "text-white text-right text-[15px] font-semibold tracking-wide overflow-x-auto whitespace-nowrap scrollbar-none z-10 transition-all duration-100";
  // If the length is between 17 and 24 characters, apply a medium-small text size (text-lg)
  } else if (displayVal.length > 16) {
    screenInput.className = "text-white text-right text-lg font-semibold tracking-wide overflow-x-auto whitespace-nowrap scrollbar-none z-10 transition-all duration-100";
  // If the length is between 11 and 16 characters, apply a medium text size (text-2xl)
  } else if (displayVal.length > 10) {
    screenInput.className = "text-white text-right text-2xl font-semibold tracking-wide overflow-x-auto whitespace-nowrap scrollbar-none z-10 transition-all duration-100";
  // Otherwise, use the standard default large font size (text-3xl)
  } else {
    screenInput.className = "text-white text-right text-3xl font-semibold tracking-wide overflow-x-auto whitespace-nowrap scrollbar-none z-10 transition-all duration-100";
  }
}

// Updates the running mathematical expression display above the main output
function updateExpressionDisplay(val) {
  // Set text content to the provided string or clear it if null/empty
  screenExpression.textContent = val || '';
}

// Toggles the trigonometry calculation mode between Radians (RAD) and Degrees (DEG)
function toggleDegRad() {
  // Flip the boolean value of isRadianMode
  isRadianMode = !isRadianMode;
  // If isRadianMode is now true, update styling and text to RAD with emerald theme
  if (isRadianMode) {
    screenMode.textContent = 'RAD';
    screenMode.className = "absolute top-2 left-3 text-[10px] font-bold tracking-widest text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded";
  // If isRadianMode is now false, update styling and text to DEG with amber theme
  } else {
    screenMode.textContent = 'DEG';
    screenMode.className = "absolute top-2 left-3 text-[10px] font-bold tracking-widest text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded";
  }
}

// --- SYNTHESIZED SOUND GENERATOR ---
// Generates a short, subtle click sound using the browser's Web Audio API (synthesizer)
function playClickSound() {
  // Exit the function immediately if sound is muted/disabled
  if (!soundEnabled) return;
  
  try {
    // If the AudioContext has not been created yet, instantiate it (lazy-load)
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    
    // If the browser suspended the audio context, resume it (autoplay policy bypass)
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    
    // Create an audio oscillator node (generates raw sound waves)
    const osc = audioCtx.createOscillator();
    // Create a gain node (controls the volume envelope over time)
    const gain = audioCtx.createGain();
    
    // Connect the oscillator wave to the volume controller (gain node)
    osc.connect(gain);
    // Connect the volume controller to the system's output speakers (destination)
    gain.connect(audioCtx.destination);
    
    // Use a pure, clean sine wave shape for the click sound
    osc.type = 'sine';
    // Set the initial pitch frequency to 600Hz at the exact current time
    osc.frequency.setValueAtTime(600, audioCtx.currentTime);
    // Quickly ramp the frequency down to 100Hz within 0.04 seconds (creates a pop/click effect)
    osc.frequency.exponentialRampToValueAtTime(100, audioCtx.currentTime + 0.04);
    
    // Set the initial volume level to a comfortable 5% (0.05)
    gain.gain.setValueAtTime(0.05, audioCtx.currentTime);
    // Fade the volume exponentially down to silence (0.001) within 0.04 seconds
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.04);
    
    // Turn the oscillator synthesizer on immediately
    osc.start(audioCtx.currentTime);
    // Program the oscillator to stop playing after 0.04 seconds
    osc.stop(audioCtx.currentTime + 0.04);
  } catch (err) {
    // Print a warning if the audio system fails (e.g., if blocked by browser autoplay rules)
    console.warn("Audio feedback blocked or not supported", err);
  }
}

// --- MATHEMATICAL PARSER ENGINE ---

// Step 1: Tokenizer - Splits a math string into structured chunks (numbers, operators, functions, etc.)
function tokenize(expr) {
  // Array to hold parsed token objects
  const tokens = [];
  // Current index pointer to iterate through the input string
  let i = 0;
  
  // Replace the visual multiply symbol (×) with * and division (÷) with / for calculations
  expr = expr.replace(/×/g, '*').replace(/÷/g, '/');
  
  // Loop until we reach the end of the math expression string
  while (i < expr.length) {
    // Read the character at the current pointer position
    const char = expr[i];
    
    // If the character is space or whitespace, skip it
    if (/\s/.test(char)) {
      i++;
      continue;
    }
    
    // Match numeric digits and decimal dots
    if (/[0-9.]/.test(char)) {
      let numStr = '';
      // Accumulate consecutive digits and decimal dots into a single string
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        numStr += expr[i];
        i++;
      }
      // Convert numeric string to float and store it as a NUMBER token
      tokens.push({ type: 'NUMBER', value: parseFloat(numStr) });
      continue;
    }
    
    // Match alphabetical words (used for functions like sin, cos, log, ln, constants like pi/e)
    if (/[a-zA-Z]/.test(char)) {
      let word = '';
      // Accumulate characters forming a full word
      while (i < expr.length && /[a-zA-Z]/.test(expr[i])) {
        word += expr[i];
        i++;
      }
      
      // Convert word to lowercase for standardized checking
      const lower = word.toLowerCase();
      // If the word represents the mathematical constant Pi, push it as a constant token
      if (lower === 'pi') {
        tokens.push({ type: 'CONSTANT', value: Math.PI });
      // If the word represents Euler's constant e, push it as a constant token
      } else if (lower === 'e') {
        tokens.push({ type: 'CONSTANT', value: Math.E });
      // If the word is a known function, push it as a FUNCTION token
      } else if (['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'sqrt'].includes(lower)) {
        tokens.push({ type: 'FUNCTION', value: lower });
      // Otherwise, reject the expression since the word is unrecognizable
      } else {
        throw new Error('Unknown word: ' + word);
      }
      continue;
    }
    
    // Match unicode character representing Pi (π)
    if (char === 'π') {
      tokens.push({ type: 'CONSTANT', value: Math.PI });
      i++;
      continue;
    }
    
    // Match Euler's constant e when it is a single isolated character (not part of words like 'log' or 'cos')
    if (char === 'e' && (i === expr.length - 1 || !/[a-zA-Z]/.test(expr[i+1]))) {
      tokens.push({ type: 'CONSTANT', value: Math.E });
      i++;
      continue;
    }
    
    // Match mathematical operators and parenthesis syntax
    if (['+', '-', '*', '/', '^', '(', ')', '!'].includes(char)) {
      tokens.push({ type: 'OPERATOR', value: char });
      i++;
      continue;
    }
    
    // Throw an error if any symbol is invalid or unexpected
    throw new Error('Invalid character: ' + char);
  }
  // Return the complete list of categorized tokens
  return tokens;
}

// Step 2: Preprocessor - Handles implicit multiplication rules and distinguishes unary negation from subtraction
function preprocessTokens(tokens) {
  // Array to hold the preprocessed list of tokens
  const processed = [];
  // Loop through all token objects
  for (let i = 0; i < tokens.length; i++) {
    // Current token being examined
    const token = tokens[i];
    
    // Handle Implicit Multiplication (e.g. "5(2+3)" becomes "5*(2+3)", or "pi sin(0)" becomes "pi*sin(0)")
    if (i > 0) {
      // Look at the token immediately before the current token
      const prev = tokens[i - 1];
      // Type of the preceding token
      const prevType = prev.type;
      // Type of the current token
      const currType = token.type;
      
      // Determine if preceding token acts as a multiplier value (number, constant, close parenthesis, factorial)
      const prevIsOperand = prevType === 'NUMBER' || prevType === 'CONSTANT' || (prevType === 'OPERATOR' && prev.value === ')') || (prevType === 'OPERATOR' && prev.value === '!');
      // Determine if current token starts a new operand block (number, constant, math function, open parenthesis)
      const currIsOperandStart = currType === 'NUMBER' || currType === 'CONSTANT' || currType === 'FUNCTION' || (currType === 'OPERATOR' && curr.value === '(');
      
      // If operand follows operand, insert an implicit multiplication '*' token between them
      if (prevIsOperand && currIsOperandStart) {
        processed.push({ type: 'OPERATOR', value: '*' });
      }
    }
    
    // Handle Unary Negation (e.g. "-5" or "sin(-pi)" instead of "8 - 5")
    if (token.type === 'OPERATOR' && token.value === '-') {
      // Look at the token before this minus operator
      const prev = i > 0 ? tokens[i - 1] : null;
      // Check if the minus is the first token, or follows another operator (excluding postfixes) or an open parenthesis
      const isUnary = !prev || 
                       (prev.type === 'OPERATOR' && prev.value !== ')' && prev.value !== '!') || 
                       (prev.type === 'FUNCTION') ||
                       (prev.type === 'OPERATOR' && prev.value === '(');
      // If it is unary, push it as a special UNARY_MINUS type with key 'u-' and skip normal operator handling
      if (isUnary) {
        processed.push({ type: 'UNARY_MINUS', value: 'u-' });
        continue;
      }
    }
    
    // Push the current token if it did not require unary substitution
    processed.push(token);
  }
  // Return the polished token stream
  return processed;
}

// Precedence rules mapping for the mathematical operators (higher values mean higher execution priority)
const PRECEDENCE = {
  '+': 2,
  '-': 2,
  '*': 3,
  '/': 3,
  '^': 4,
  'u-': 5, // Unary minus precedence (e.g. negation takes priority over basic subtraction)
  '!': 6   // Factorial precedence (highest priority operator)
};

// Associativity mappings indicating the parsing directions for operators
const ASSOCIATIVITY = {
  '+': 'L', // Left-associative: 1 + 2 + 3 parses as (1 + 2) + 3
  '-': 'L', // Left-associative
  '*': 'L', // Left-associative
  '/': 'L', // Left-associative
  '^': 'R', // Right-associative: 2 ^ 3 ^ 2 parses as 2 ^ (3 ^ 2)
  'u-': 'R', // Right-associative
  '!': 'L'  // Left-associative (postfix factorial)
};

// Step 3: Shunting-Yard Algorithm - Converts infix token list (1 + 2) to postfix notation (1 2 +)
function shuntingYard(tokens) {
  // Output queue to contain final Reverse Polish Notation (RPN) expression
  const outputQueue = [];
  // Temporary stack to hold operators and functions waiting to be ordered
  const operatorStack = [];
  
  // Iterate through each token in the token stream
  for (const token of tokens) {
    // If the token is a number or constant, push it directly to the output queue
    if (token.type === 'NUMBER' || token.type === 'CONSTANT') {
      outputQueue.push(token);
    // If the token is a function or unary negation, push it directly to the operator stack
    } else if (token.type === 'FUNCTION' || token.type === 'UNARY_MINUS') {
      operatorStack.push(token);
    // If the token is a postfix factorial (!) operator
    } else if (token.type === 'OPERATOR' && token.value === '!') {
      // Loop to pop operators with higher/equal precedence off the stack and put them in output
      while (operatorStack.length > 0) {
        const top = operatorStack[operatorStack.length - 1];
        if (
          top.type === 'UNARY_MINUS' ||
          top.type === 'FUNCTION' ||
          (top.type === 'OPERATOR' && (
            (ASSOCIATIVITY[token.value] === 'L' && PRECEDENCE[token.value] <= PRECEDENCE[top.value]) ||
            (ASSOCIATIVITY[token.value] === 'R' && PRECEDENCE[token.value] < PRECEDENCE[top.value])
          ))
        ) {
          outputQueue.push(operatorStack.pop());
        } else {
          break;
        }
      }
      // Add the factorial token directly to the output queue
      outputQueue.push(token);
    // If the token is a standard binary operator (+, -, *, /, ^)
    } else if (token.type === 'OPERATOR' && token.value !== '(' && token.value !== ')') {
      const op = token.value;
      // Loop to empty stack operators that have higher precedence or equal left-associated precedence
      while (operatorStack.length > 0) {
        const top = operatorStack[operatorStack.length - 1];
        // Stop if we hit an open parenthesis boundary
        if (top.value === '(') break;
        
        // Find precedence level of the top operator (functions act as precedence 6)
        const topPrec = top.type === 'UNARY_MINUS' ? PRECEDENCE['u-'] : (top.type === 'FUNCTION' ? 6 : PRECEDENCE[top.value]);
        const tokenPrec = PRECEDENCE[op];
        
        // If top operator has higher precedence, move it from stack to output queue
        if (
          top.type === 'FUNCTION' ||
          top.type === 'UNARY_MINUS' ||
          topPrec > tokenPrec ||
          (topPrec === tokenPrec && ASSOCIATIVITY[op] === 'L')
        ) {
          outputQueue.push(operatorStack.pop());
        } else {
          break;
        }
      }
      // Push the current operator onto the waiting stack
      operatorStack.push(token);
    // If the token is an open parenthesis, push it directly onto the stack
    } else if (token.type === 'OPERATOR' && token.value === '(') {
      operatorStack.push(token);
    // If the token is a close parenthesis
    } else if (token.type === 'OPERATOR' && token.value === ')') {
      let foundOpen = false;
      // Pop operators from stack to output queue until an open parenthesis is found
      while (operatorStack.length > 0) {
        const top = operatorStack[operatorStack.length - 1];
        if (top.value === '(') {
          operatorStack.pop(); // Remove the open parenthesis from the stack
          foundOpen = true;
          break;
        } else {
          outputQueue.push(operatorStack.pop());
        }
      }
      // If no open parenthesis was ever found, the equation has mismatched parentheses
      if (!foundOpen) throw new Error('Mismatched parentheses');
      // If a function was prefixing this parenthesis block, move it to the output queue now
      if (operatorStack.length > 0 && operatorStack[operatorStack.length - 1].type === 'FUNCTION') {
        outputQueue.push(operatorStack.pop());
      }
    }
  }
  
  // Flush any remaining operators left on the stack to the output queue
  while (operatorStack.length > 0) {
    const top = operatorStack[operatorStack.length - 1];
    // If parentheses remain, the equation has mismatched parenthesis counts
    if (top.value === '(' || top.value === ')') {
      throw new Error('Mismatched parentheses');
    }
    outputQueue.push(operatorStack.pop());
  }
  
  // Return the postfix RPN expression list
  return outputQueue;
}

// Calculates factorial of a number iteratively (only integer non-negative values)
function factorial(n) {
  // If negative, return NaN (not a number) as factorial is undefined for negative numbers
  if (n < 0) return NaN;
  // By mathematical definition, 0! and 1! equal 1
  if (n === 0 || n === 1) return 1;
  // If not a whole number, return NaN
  if (!Number.isInteger(n)) return NaN;
  let res = 1;
  // Multiply values progressively: 1 * 2 * 3 * ... * n
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

// Step 4: RPN Evaluator - Processes postfix tokens using a stack to compute the final result
function evaluateRPN(rpnTokens) {
  // Stack to store values during calculation
  const stack = [];
  
  // Loop through each token in the RPN stream
  for (const token of rpnTokens) {
    // If the token is a number or mathematical constant, push its raw numeric value to the stack
    if (token.type === 'NUMBER' || token.type === 'CONSTANT') {
      stack.push(token.value);
    // If the token is a unary minus (negation)
    } else if (token.type === 'UNARY_MINUS') {
      if (stack.length < 1) throw new Error('Invalid syntax');
      const val = stack.pop(); // Get top value
      stack.push(-val); // Push its negative value back
    // If the token is a function (sin, cos, tan, log, etc.)
    } else if (token.type === 'FUNCTION') {
      if (stack.length < 1) throw new Error('Invalid syntax');
      const arg = stack.pop(); // Get argument value
      let res;
      
      // Helper function converting Degrees to Radians if isRadianMode is false
      const toRad = (x) => isRadianMode ? x : (x * Math.PI) / 180;
      // Helper function converting Radians to Degrees if isRadianMode is false
      const fromRad = (x) => isRadianMode ? x : (x * 180) / Math.PI;
      
      // Execute the matching mathematical function
      switch (token.value) {
        case 'sin': res = Math.sin(toRad(arg)); break;
        case 'cos': res = Math.cos(toRad(arg)); break;
        case 'tan': res = Math.tan(toRad(arg)); break;
        case 'asin': res = fromRad(Math.asin(arg)); break;
        case 'acos': res = fromRad(Math.acos(arg)); break;
        case 'atan': res = fromRad(Math.atan(arg)); break;
        case 'ln': res = Math.log(arg); break; // Natural log
        case 'log': res = Math.log10(arg); break; // Common log (base 10)
        case 'sqrt': res = Math.sqrt(arg); break; // Square root
        default: throw new Error('Unknown function: ' + token.value);
      }
      // Push calculated result back onto the stack
      stack.push(res);
    // If the token is an operator (+, -, *, /, ^, !)
    } else if (token.type === 'OPERATOR') {
      // Handle the factorial operator
      if (token.value === '!') {
        if (stack.length < 1) throw new Error('Invalid syntax');
        const arg = stack.pop(); // Pop top value
        stack.push(factorial(arg)); // Push computed factorial back
        continue;
      }
      
      // Binary operators require two values (a and b) from the stack
      if (stack.length < 2) throw new Error('Invalid syntax');
      const b = stack.pop(); // Second value is popped first (due to stack order LIFO)
      const a = stack.pop(); // First value is popped second
      let res;
      
      // Execute the matching arithmetic operation
      switch (token.value) {
        case '+': res = a + b; break;
        case '-': res = a - b; break;
        case '*': res = a * b; break;
        case '/': 
          // Division by zero throws an explicit error
          if (b === 0) throw new Error('DivByZero');
          res = a / b; 
          break;
        case '^': res = Math.pow(a, b); break; // Exponentiation
        default: throw new Error('Unknown operator: ' + token.value);
      }
      // Push the operator's output back onto the stack
      stack.push(res);
    }
  }
  
  // If calculation completes correctly, exactly one final result value should remain on stack
  if (stack.length !== 1) throw new Error('Invalid syntax');
  return stack[0];
}

// Master Function: Orchestrates full mathematical string parsing, converting, and calculating
function parseAndEvaluate(expr) {
  // 1. Convert math expression string to tokens
  const tokens = tokenize(expr);
  // 2. Adjust token list (implicit multiply / unary minus)
  const processed = preprocessTokens(tokens);
  // 3. Convert token list to postfix (RPN) format
  const rpn = shuntingYard(processed);
  // 4. Compute RPN stack and return the final mathematical number
  return evaluateRPN(rpn);
}

// --- UI EVENT HANDLERS ---

// Handles appending a numeric digit to the screen input string
function handleDigit(digit) {
  // If screen is flagged to reset (e.g. right after an evaluation result)
  if (shouldResetScreen) {
    currentInput = digit; // Overwrite current input with the new digit
    shouldResetScreen = false; // Turn off the reset flag
    updateExpressionDisplay(''); // Clear the top history screen
  } else {
    // If the display currently shows just a single '0', replace it to avoid '05'
    if (currentInput === '0') {
      currentInput = digit;
    // Otherwise, append the digit directly
    } else {
      currentInput += digit;
    }
  }
  // Render the updated string to the main display screen
  updateInputDisplay(currentInput);
}

// Handles appending a decimal point (.) to the screen input string
function handleDecimal() {
  // If screen is flagged to reset
  if (shouldResetScreen) {
    currentInput = '0.'; // Reset the number to a fresh decimal point starting with 0
    shouldResetScreen = false;
    updateExpressionDisplay('');
  } else {
    // Append the decimal dot directly to the expression
    currentInput += '.';
  }
  updateInputDisplay(currentInput);
}

// Handles appending an arithmetic operator (+, -, *, /, ^)
function handleOperator(op) {
  // If user clicks operator right after an evaluation, clear the expression history display
  if (shouldResetScreen) {
    shouldResetScreen = false;
    updateExpressionDisplay('');
  }
  
  let displayOp = op;
  // Standardize multiplication display to '×'
  if (op === '*') displayOp = '×';
  // Standardize division display to '÷'
  if (op === '/') displayOp = '÷';
  
  // If the calculator is at starting state '0' and operator is minus, replace '0' to start a negative number
  if (currentInput === '0' && op === '-') {
    currentInput = '-';
  // Otherwise, append the operator symbol
  } else {
    currentInput += displayOp;
  }
  updateInputDisplay(currentInput);
}

// Handles appending a math function name and opening parenthesis (e.g. "sin(")
function handleFunction(fn) {
  // If screen is flagged to reset
  if (shouldResetScreen) {
    currentInput = fn + '('; // Overwrite screen with function call
    shouldResetScreen = false;
    updateExpressionDisplay('');
  } else {
    // If starting state is '0', replace it with function call
    if (currentInput === '0') {
      currentInput = fn + '(';
    // Otherwise, append it directly
    } else {
      currentInput += fn + '(';
    }
  }
  updateInputDisplay(currentInput);
}

// Handles appending a mathematical constant (π or e)
function handleConstant(constChar) {
  // If screen is flagged to reset
  if (shouldResetScreen) {
    currentInput = constChar; // Overwrite screen with the constant
    shouldResetScreen = false;
    updateExpressionDisplay('');
  } else {
    // If starting state is '0', replace it with the constant
    if (currentInput === '0') {
      currentInput = constChar;
    // Otherwise, append it directly
    } else {
      currentInput += constChar;
    }
  }
  updateInputDisplay(currentInput);
}

// Handles appending open/close parentheses
function handleParenthesis(paren) {
  // If screen is flagged to reset
  if (shouldResetScreen) {
    currentInput = paren; // Overwrite screen with parenthesis
    shouldResetScreen = false;
    updateExpressionDisplay('');
  } else {
    // If starting state is '0', replace it with parenthesis
    if (currentInput === '0') {
      currentInput = paren;
    // Otherwise, append it directly
    } else {
      currentInput += paren;
    }
  }
  updateInputDisplay(currentInput);
}

// Handles appending a postfix operator (specifically factorial '!')
function handlePostfix(op) {
  // If screen is flagged to reset
  if (shouldResetScreen) {
    shouldResetScreen = false;
    updateExpressionDisplay('');
  }
  // Append factorial symbol directly
  currentInput += op;
  updateInputDisplay(currentInput);
}

// Master Evaluation Action: Computes the equation string currently on the screen when '=' is pressed
function handleEvaluate() {
  // Do nothing if we already just evaluated the screen
  if (shouldResetScreen) return;
  
  try {
    // 1. Execute calculation parser on the input string
    const result = parseAndEvaluate(currentInput);
    // 2. Set the top expression display to show the calculated formula followed by '='
    updateExpressionDisplay(`${currentInput} =`);
    // 3. Format the result to fit clean numbers constraints
    currentInput = formatResult(result);
    // 4. Render output to display screen
    updateInputDisplay(currentInput);
    // 5. Flag screen to reset on next numeric key press
    shouldResetScreen = true;
  } catch (err) {
    // Print syntax issues to console logs
    console.error(err);
    // Display the failed formula on the top screen
    updateExpressionDisplay(currentInput);
    // Show 'Error' in red/white inside the main screen
    updateInputDisplay('Error');
    // Flag screen to reset on next numeric key press
    shouldResetScreen = true;
  }
}

// Formats arithmetic results to prevent overflow and clean up float precision issues
function formatResult(num) {
  // If calculated value is NaN or Infinity, output 'Error'
  if (isNaN(num) || !isFinite(num)) return 'Error';
  
  const str = num.toString();
  // If value is a decimal float that is too long, round it to 10 decimal places to eliminate IEEE float errors
  if (str.includes('.') && str.length > 12) {
    const fixed = parseFloat(num.toFixed(10));
    // If the rounded string fits within 12 characters, output it directly
    if (fixed.toString().length <= 12) return fixed.toString();
    // Otherwise, print to precision 8, stripping trailing zeroes
    return num.toPrecision(8).replace(/\.?0+$/, '');
  }
  // If integer is too large to fit the viewport width, convert it to standard scientific notation
  if (str.length > 12) {
    if (Math.abs(num) > 1e12 || Math.abs(num) < 1e-6) {
      return num.toExponential(6);
    }
    return num.toPrecision(10).replace(/\.?0+$/, '');
  }
  // Return standard number representation
  return str;
}

// Resets calculator to starting default clean state
function handleClear() {
  currentInput = '0';
  shouldResetScreen = false;
  updateInputDisplay('0');
  updateExpressionDisplay('');
}

// Deletes the last character or whole scientific function blocks (e.g. deletes 'sin(' in one go)
function handleBackspace() {
  // If calculator just finished evaluation, backspace behaves like clicking 'C' (Clear)
  if (shouldResetScreen) {
    handleClear();
    return;
  }
  
  // List of functions that end with '('
  const functions = ['asin(', 'acos(', 'atan(', 'sin(', 'cos(', 'tan(', 'log(', 'ln(', 'sqrt('];
  let deleted = false;
  // Check if current input string ends with any function name from the array
  for (const fn of functions) {
    if (currentInput.endsWith(fn)) {
      // Slice off the length of the function name from the end of the input string
      currentInput = currentInput.slice(0, -fn.length);
      deleted = true;
      break;
    }
  }
  
  // If no scientific function name matched, slice off just a single last character
  if (!deleted) {
    if (currentInput.length > 1) {
      currentInput = currentInput.slice(0, -1);
    // If we delete the last remaining character, fall back to default starting display '0'
    } else {
      currentInput = '0';
    }
  }
  
  // Render output to screen
  updateInputDisplay(currentInput);
}

// Triggers active pressed styling animation (btn-active CSS class) to matching buttons
function flashButton(btnText) {
  // Find all button elements with class 'btn'
  const buttons = document.querySelectorAll('button.btn');
  // Loop through buttons to find a text match
  for (const btn of buttons) {
    if (btn.textContent.trim() === btnText) {
      // Add the active visual class to shrink and highlight the button
      btn.classList.add('btn-active');
      // Remove the active class after 100 milliseconds
      setTimeout(() => btn.classList.remove('btn-active'), 100);
      break;
    }
  }
}

// --- BUTTONS EVENT LISTENERS ---

// UI button click event listener using event delegation on the grid container
buttonsContainer.addEventListener('click', (e) => {
  // Find the closest button element that was clicked
  const button = e.target.closest('button');
  // Exit if click was not on a button, or on the header sound toggle button
  if (!button || button.id === 'sound-toggle') return;
  
  // Get text value inside the button and convert to lowercase
  const val = button.textContent.trim().toLowerCase();
  // Play simulated click sound feedback
  playClickSound();
  
  // Call the appropriate handler based on the button text
  if (val === 'c') {
    handleClear();
  } else if (val === '=') {
    handleEvaluate();
  } else if (val === '⌫') {
    handleBackspace();
  } else if (['+', '-', '*', '/', '^'].includes(val)) {
    handleOperator(val);
  } else if (val === '.') {
    handleDecimal();
  } else if (['(', ')'].includes(val)) {
    handleParenthesis(val);
  } else if (val === '!') {
    handlePostfix(val);
  } else if (['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log'].includes(val)) {
    handleFunction(val);
  } else if (val === '√') {
    handleFunction('sqrt');
  } else if (['π', 'e'].includes(val)) {
    handleConstant(val);
  } else if (val === 'deg/rad') {
    toggleDegRad();
  } else {
    // Normal numeric digit characters ('0' to '9')
    handleDigit(button.textContent.trim());
  }
});

// Click listener to toggle the haptic click sound on and off
soundToggleBtn.addEventListener('click', (e) => {
  // Toggle the boolean sound state
  soundEnabled = !soundEnabled;
  // If sound is enabled, show speaker waves icon, hide muted icon, and play click
  if (soundEnabled) {
    soundOnIcon.classList.remove('hidden');
    soundOffIcon.classList.add('hidden');
    playClickSound();
  // If sound is disabled, hide speaker waves icon and show muted icon
  } else {
    soundOnIcon.classList.add('hidden');
    soundOffIcon.classList.remove('hidden');
  }
  // Stop propagation to prevent clicks bubble-triggering general button actions
  e.stopPropagation();
});

// Keyboard support bindings mapping keys to matching actions
document.addEventListener('keydown', (e) => {
  let key = e.key;
  
  // Prevent default browser shortcuts for letters that we map to scientific operations
  if (['s', 'c', 't', 'l', 'g', 'p', 'e', 'q', 'r', 'o', 'd'].includes(key.toLowerCase()) && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
  }

  // Escape or Delete keys trigger clear
  if (key === 'Escape' || key === 'Delete') {
    handleClear();
    flashButton('C');
    playClickSound();
    e.preventDefault();
  // Enter or Equal keys trigger evaluation
  } else if (key === 'Enter' || key === '=') {
    handleEvaluate();
    flashButton('=');
    playClickSound();
    e.preventDefault();
  // Backspace key triggers backspace deletion
  } else if (key === 'Backspace') {
    handleBackspace();
    flashButton('⌫');
    playClickSound();
    e.preventDefault();
  // Arithmetic operator keys
  } else if (['+', '-', '*', '/'].includes(key)) {
    handleOperator(key);
    flashButton(key);
    playClickSound();
    e.preventDefault();
  // 'x' or 'X' key acts as multiply operator
  } else if (key === 'x' || key === 'X') {
    handleOperator('*');
    flashButton('*');
    playClickSound();
    e.preventDefault();
  // Number digit keys
  } else if (['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(key)) {
    handleDigit(key);
    flashButton(key);
    playClickSound();
    e.preventDefault();
  // Dot or comma keys trigger decimal point
  } else if (key === '.' || key === ',') {
    handleDecimal();
    flashButton('.');
    playClickSound();
    e.preventDefault();
  // Parentheses keys
  } else if (key === '(' || key === ')') {
    handleParenthesis(key);
    flashButton(key);
    playClickSound();
    e.preventDefault();
  // Exponentiation carat key
  } else if (key === '^') {
    handleOperator('^');
    flashButton('^');
    playClickSound();
    e.preventDefault();
  // Factorial exclamation mark key
  } else if (key === '!') {
    handlePostfix('!');
    flashButton('!');
    playClickSound();
    e.preventDefault();
  // 's' or 'S' maps to sin(
  } else if (key.toLowerCase() === 's') {
    handleFunction('sin');
    flashButton('sin');
    playClickSound();
  // 'c' or 'C' maps to cos(
  } else if (key.toLowerCase() === 'c') {
    handleFunction('cos');
    flashButton('cos');
    playClickSound();
  // 't' or 'T' maps to tan(
  } else if (key.toLowerCase() === 't') {
    handleFunction('tan');
    flashButton('tan');
    playClickSound();
  // 'l' or 'L' maps to ln(
  } else if (key.toLowerCase() === 'l') {
    handleFunction('ln');
    flashButton('ln');
    playClickSound();
  // 'g' or 'G' maps to log(
  } else if (key.toLowerCase() === 'g') {
    handleFunction('log');
    flashButton('log');
    playClickSound();
  // 'p' or 'P' maps to constant Pi (π)
  } else if (key.toLowerCase() === 'p') {
    handleConstant('π');
    flashButton('π');
    playClickSound();
  // 'e' or 'E' maps to constant e
  } else if (key.toLowerCase() === 'e') {
    handleConstant('e');
    flashButton('e');
    playClickSound();
  // 'q' or 'r' maps to square root (√)
  } else if (key.toLowerCase() === 'q' || key.toLowerCase() === 'r') {
    handleFunction('sqrt');
    flashButton('√');
    playClickSound();
  // 'd' or 'D' maps to RAD/DEG toggle
  } else if (key.toLowerCase() === 'd') {
    toggleDegRad();
    flashButton('deg/rad');
    playClickSound();
  }
});
