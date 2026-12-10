export interface ExternalFulfillmentRequest {
  orderId: string;
  orderNumber: string;
  productId: string;
  quantity: number;
  customerEmail: string;
}

export interface ExternalFulfillmentResult {
  status: "fulfilled" | "manual_pending" | "failed";
  payload?: string;
  referenceId?: string;
}

export interface FulfillmentProvider {
  readonly name: string;
  fulfill(req: ExternalFulfillmentRequest): Promise<ExternalFulfillmentResult>;
}
