
import React, { useState, useEffect } from 'react';
import { UseFormReturn } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ChevronDown, ChevronUp, UserPlus } from 'lucide-react';
import { QuickPatientFormData } from '@/hooks/useQuickPatientForm';
import PatientPhotoCapture from '../pacientes/PatientPhotoCapture';
import SelectOrigemLead from '../pacientes/SelectOrigemLead';
import { formatarDataNascimento, parseDataNascimento, calcularIdade } from '@/utils/idade';

interface QuickPatientFormFieldsProps {
  form: UseFormReturn<QuickPatientFormData>;
}

const QuickPatientFormFields = ({ form }: QuickPatientFormFieldsProps) => {
  const [mostrarComplementares, setMostrarComplementares] = useState(false);

  return (
    <div className="space-y-4">
      {/* Bloco Essencial Rápido (Recepção — preenchimento em poucos segundos) */}
      <Card className="shadow-sm border-primary/25">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-primary" />
            Dados Essenciais do Paciente
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <FormField
            control={form.control}
            name="nome"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="font-medium">Nome Completo *</FormLabel>
                <FormControl>
                  <Input
                    placeholder="Nome completo do paciente"
                    className="h-11"
                    autoFocus
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField
              control={form.control}
              name="telefone"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="font-medium">Telefone / WhatsApp *</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="(82) 99999-9999"
                      className="h-11"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="origemLead"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="font-medium">Origem do Lead</FormLabel>
                  <FormControl>
                    <SelectOrigemLead
                      value={field.value || ''}
                      onChange={field.onChange}
                      placeholder="Como conheceu?"
                      triggerClassName="h-11"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </CardContent>
      </Card>

      {/* Botão recolhível preservando 100% dos campos complementares para etapas posteriores */}
      <Button
        type="button"
        variant="outline"
        onClick={() => setMostrarComplementares((v) => !v)}
        data-testid="btn-toggle-campos-complementares-quick-patient"
        className="w-full justify-between h-10 text-xs font-medium"
      >
        <span>
          {mostrarComplementares
            ? 'Ocultar dados complementares, endereço e histórico'
            : 'Adicionar dados complementares (CPF, e-mail, endereço, convênio, histórico e foto — opcional)'}
        </span>
        {mostrarComplementares ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </Button>

      {mostrarComplementares && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6">
      {/* Coluna Principal - Dados Complementares */}
      <div className="lg:col-span-2 space-y-6">
        <Card className="shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="text-base font-semibold text-foreground">Documentos, Contato e Endereço</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-medium">E-mail</FormLabel>
                    <FormControl>
                      <Input
                        type="email"
                        placeholder="email@exemplo.com"
                        className="h-11"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="cpf"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-medium">CPF</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="000.000.000-00"
                        className="h-11"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="dataNascimento"
                render={({ field }) => {
                  const [display, setDisplay] = useState(formatarDataNascimento(field.value));
                  const idade = calcularIdade(field.value);

                  useEffect(() => {
                    setDisplay(formatarDataNascimento(field.value));
                  }, [field.value]);

                  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
                    e.preventDefault();
                    const text = e.clipboardData.getData('text');
                    const parsed = parseDataNascimento(text);
                    if (parsed) {
                      setDisplay(formatarDataNascimento(parsed));
                      field.onChange(parsed);
                    } else {
                      setDisplay(text);
                    }
                  };

                  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
                    const parsed = parseDataNascimento(e.target.value);
                    if (parsed) {
                      setDisplay(formatarDataNascimento(parsed));
                      field.onChange(parsed);
                    }
                  };

                  return (
                    <FormItem>
                      <FormLabel className="font-medium">Data de Nascimento</FormLabel>
                      <FormControl>
                        <Input
                          type="text"
                          placeholder="dd/mm/aaaa"
                          className="h-11"
                          value={display}
                          onChange={(e) => setDisplay(e.target.value)}
                          onPaste={handlePaste}
                          onBlur={handleBlur}
                        />
                      </FormControl>
                      {idade !== undefined && (
                        <p className="text-xs text-muted-foreground mt-1">{idade} anos</p>
                      )}
                      <FormMessage />
                    </FormItem>
                  );
                }}
              />

              <FormField
                control={form.control}
                name="rg"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-medium">RG</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="00.000.000-0"
                        className="h-11"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="profissao"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-medium">Profissão</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Profissão"
                        className="h-11"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="endereco"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="font-medium">Endereço</FormLabel>
                  <FormControl>
                    <Input 
                      placeholder="Endereço completo" 
                      className="h-11"
                      {...field} 
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="estadoCivil"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-medium">Estado Civil</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || ''}>
                      <FormControl>
                        <SelectTrigger className="h-11">
                          <SelectValue placeholder="Selecione..." />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="solteiro">Solteiro(a)</SelectItem>
                        <SelectItem value="casado">Casado(a)</SelectItem>
                        <SelectItem value="divorciado">Divorciado(a)</SelectItem>
                        <SelectItem value="viuvo">Viúvo(a)</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="convenio"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-medium">Convênio</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || ''}>
                      <FormControl>
                        <SelectTrigger className="h-11">
                          <SelectValue placeholder="Selecione" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="particular">Particular</SelectItem>
                        <SelectItem value="unimed">Unimed</SelectItem>
                        <SelectItem value="bradesco">Bradesco Saúde</SelectItem>
                        <SelectItem value="amil">Amil</SelectItem>
                        <SelectItem value="sulamerica">SulAmérica</SelectItem>
                        <SelectItem value="outros">Outros</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </CardContent>
        </Card>

        {/* Histórico Médico */}
        <Card className="shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg font-semibold text-foreground">Histórico Médico</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <FormField
              control={form.control}
              name="ultimaConsulta"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="font-medium">Quando foi a última consulta odontológica?</FormLabel>
                  <FormControl>
                    <Input 
                      placeholder="Ex: 6 meses atrás, 1 ano, nunca fui, etc." 
                      className="h-11"
                      {...field} 
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="historicoMedico"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="font-medium">Histórico Médico</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Descreva o histórico médico do paciente..."
                      className="resize-none min-h-[100px]"
                      rows={4}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="alergias"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-medium">Alergias</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Liste as alergias conhecidas..."
                        className="resize-none min-h-[80px]"
                        rows={3}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="medicamentos"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-medium">Medicamentos em Uso</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Liste os medicamentos que o paciente está tomando..."
                        className="resize-none min-h-[80px]"
                        rows={3}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="observacoes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="font-medium">Observações Gerais</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Observações adicionais..."
                      className="resize-none min-h-[100px]"
                      rows={4}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>
      </div>

      {/* Coluna Lateral - Foto do Paciente */}
      <div className="lg:col-span-1">
        <Card className="shadow-sm sticky top-6">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg font-semibold text-foreground">Foto do Paciente</CardTitle>
          </CardHeader>
          <CardContent className="flex justify-center">
            <FormField
              control={form.control}
              name="foto"
              render={({ field }) => (
                <FormItem className="w-full">
                  <FormControl>
                    <PatientPhotoCapture
                      currentPhoto={field.value}
                      onPhotoChange={(photo) => field.onChange(photo || '')}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>
      </div>
      </div>
      )}
    </div>
  );
};

export default QuickPatientFormFields;
