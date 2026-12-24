// Mensalidade e crédito de cada cliente. A lista vem do banco (Configurações > Clientes) a cada abertura do painel,
// então todos veem os mesmos valores. Nada fica salvo no navegador nem no código.
export interface ContractValue {
  cliente: string;
  valorMensalPago: number;
  valorMensalCredito: number;
}

/** Cópia do cadastro que as telas leem; o servidor a refaz todo dia. */
export const CONTRATOS_FILE_NAME = "__contract_values_config__";

const contractValueMap = new Map<string, ContractValue>();

export const definirContratos = (values: ContractValue[]) => {
  contractValueMap.clear();
  values.forEach((c) => contractValueMap.set(c.cliente.toLowerCase().trim(), c));
};

/** Depois de editar o cadastro: aplica na tela sem esperar recarregar. */
export function saveContractValues(values: ContractValue[]): void {
  definirContratos(values);
  window.dispatchEvent(new CustomEvent("contractValuesUpdated"));
}

export function getClientContract(clientName: string): ContractValue | null {
  if (!clientName) return null;
  
  const normalized = clientName.toLowerCase().trim();
  const normalizedNoSpaces = normalized.replace(/\s+/g, '');
  
  // Try exact match first
  const exactMatch = contractValueMap.get(normalized);
  if (exactMatch) return exactMatch;
  
  // Alphanumeric-only version for fuzzy matching (catches "EM 7" vs "EM7", "EM-7", etc.)
  const normalizedAlphanumOnly = normalized.replace(/[^a-z0-9]/g, '');

  // Try partial match against the live map (includes user-saved clients)
  for (const contract of contractValueMap.values()) {
    const contractNormalized = contract.cliente.toLowerCase().trim();
    const contractNoSpaces = contractNormalized.replace(/\s+/g, '');
    const contractAlphanumOnly = contractNormalized.replace(/[^a-z0-9]/g, '');
    if (
      contractNormalized.includes(normalized) ||
      normalized.includes(contractNormalized) ||
      contractNoSpaces === normalizedNoSpaces ||
      (normalizedAlphanumOnly.length > 1 && contractAlphanumOnly === normalizedAlphanumOnly)
    ) {
      return contract;
    }
  }
  
  return null;
}

export function calculateCreditUsage(valorConsumido: number, valorMensalCredito: number): {
  percentual: number;
  isWarning: boolean;
  isCritical: boolean;
} {
  if (valorMensalCredito <= 0) {
    return { percentual: 0, isWarning: false, isCritical: false };
  }
  
  const percentual = (valorConsumido / valorMensalCredito) * 100;
  
  // Traffic light system: <60% OK, 60-80% Atenção, >80% Alerta
  return {
    percentual: Math.round(percentual * 10) / 10,
    isWarning: percentual >= 60 && percentual < 80,
    isCritical: percentual >= 80,
  };
}
