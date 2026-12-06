export interface PasswordPolicyResult {
  isValid: boolean;
  missingRequirements: string[];
  errorMessage: string | null;
}

export interface PasswordConfirmationResult {
  isValid: boolean;
  policy: PasswordPolicyResult;
  doMatch: boolean;
  policyErrorMessage: string | null;
  matchErrorMessage: string | null;
  errorMessage: string | null;
}

const SPECIAL_CHAR_REGEX = /[^a-zA-Z0-9çğıöşüÇĞİÖŞÜ\s]/;

/**
 * Ortak şifre politikası doğrulaması (Kayıt ve Şifre Değiştirme ekranları):
 * - En az 8 karakter
 * - En az 1 rakam
 * - En az 1 özel karakter
 * - Büyük/küçük harf zorunluluğu yok
 */
export const validatePasswordPolicy = (password: string): PasswordPolicyResult => {
  const minLengthMet = password.length >= 8;
  const hasNumberMet = /[0-9]/.test(password);
  const hasSpecialCharMet = SPECIAL_CHAR_REGEX.test(password);

  const missingRequirements: string[] = [];
  if (!minLengthMet) {
    missingRequirements.push('en az 8 karakter');
  }
  if (!hasNumberMet) {
    missingRequirements.push('en az 1 rakam');
  }
  if (!hasSpecialCharMet) {
    missingRequirements.push('en az 1 özel karakter (ör. !, @, #, ., _)');
  }

  const isValid = missingRequirements.length === 0;

  let errorMessage: string | null = null;
  if (missingRequirements.length === 1) {
    if (!minLengthMet) {
      errorMessage = 'Şifreniz en az 8 karakter uzunluğunda olmalıdır.';
    } else if (!hasNumberMet) {
      errorMessage = 'Şifreniz en az 1 rakam içermelidir.';
    } else {
      errorMessage = 'Şifreniz en az 1 özel karakter (ör. !, @, #, ., _) içermelidir.';
    }
  } else if (missingRequirements.length === 2) {
    errorMessage = `Şifreniz şu şartları sağlamalıdır: ${missingRequirements[0]} ve ${missingRequirements[1]}.`;
  } else if (missingRequirements.length === 3) {
    errorMessage = `Şifreniz şu şartları sağlamalıdır: ${missingRequirements[0]}, ${missingRequirements[1]} ve ${missingRequirements[2]}.`;
  }

  return {
    isValid,
    missingRequirements,
    errorMessage,
  };
};

export const validatePasswordWithConfirmation = (
  password: string,
  confirmPassword: string
): PasswordConfirmationResult => {
  const policy = validatePasswordPolicy(password);
  const doMatch = password.length > 0 && password === confirmPassword;
  const policyErrorMessage = policy.errorMessage;
  const matchErrorMessage =
    password !== confirmPassword ? 'Girdiğiniz şifreler birbiriyle eşleşmiyor.' : null;

  return {
    isValid: policy.isValid && doMatch,
    policy,
    doMatch,
    policyErrorMessage,
    matchErrorMessage,
    errorMessage: policyErrorMessage || matchErrorMessage,
  };
};
