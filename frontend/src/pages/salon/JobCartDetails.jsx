/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Alert,
  Col,
  FormGroup,
  Input,
  Label,
  Modal,
  ModalBody,
  ModalHeader,
  Row,
  Spinner,
} from "reactstrap";
import { Button, Icon } from "@/components/Component";
import ToastMessage from "@/components/salon/ToastMessage";
import PageShell from "@/components/salon/PageShell";
import StatusBadge from "@/components/salon/StatusBadge";
import { useAuth } from "@/auth/AuthContext";
import { salonApi } from "@/services/salonApi";
import {
  formatDate,
  formatMoney,
  minDateTimeInput,
  toLocalInput,
} from "@/utils/salonFormat";

const JobCartDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [cart, setCart] = useState(null);
  const [refs, setRefs] = useState({
    staff: [],
    services: [],
    packages: [],
    products: [],
  });
  const [productId, setProductId] = useState("");
  const [productStaffId, setProductStaffId] = useState("");
  const [productQuantity, setProductQuantity] = useState(1);
  const [customerSummary, setCustomerSummary] = useState(null);
  const [form, setForm] = useState({
    customerName: "",
    phone: "",
    startTime: "",
    staffId: "",
    bookingNote: "",
  });
  const [servicePickerOpen, setServicePickerOpen] = useState(false);
  const [servicePickerCategoryId, setServicePickerCategoryId] = useState("");
  const [servicePickerSearch, setServicePickerSearch] = useState("");
  const [packageId, setPackageId] = useState("");
  const [packageStaffId, setPackageStaffId] = useState("");
  const [customPackage, setCustomPackage] = useState({
    serviceIds: [],
    name: "",
    specialPrice: "",
    validityDays: 30,
    usageLimit: 1,
  });
  const [redemptionSelections, setRedemptionSelections] = useState({});
  const [couponCode, setCouponCode] = useState("");
  const [billingForm, setBillingForm] = useState({
    invoiceType: "BILL_OF_SUPPLY",
    status: "ISSUED",
    discountAmount: 0,
    billingNote: "",
  });
  const [payments, setPayments] = useState([{ method: "CASH", amount: "" }]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await salonApi.jobCarts.get(id);
      const next = response.data;
      setCart(next);
      setForm({
        customerName: next.customer?.name || "",
        phone: next.customer?.phone || "",
        startTime: toLocalInput(next.startTime),
        staffId: next.staffId || "",
        bookingNote: next.bookingNote || "",
      });
      setBillingForm({
        invoiceType: next.invoice?.invoiceType || "BILL_OF_SUPPLY",
        status: next.invoice?.status === "DRAFT" ? "DRAFT" : "ISSUED",
        discountAmount: 0,
        billingNote: next.invoice?.billingNote || "",
      });
      const referenceResponse = await salonApi.jobCarts.references({
        ...(next.salonId ? { salonId: next.salonId } : {}),
        ...(next.branchId ? { branchId: next.branchId } : {}),
      });
      setRefs(
        referenceResponse.data || {
          staff: [],
          services: [],
          packages: [],
          products: [],
        }
      );
      const summaryResponse = await salonApi.jobCarts.customerSummary({
        customerId: next.customerId,
      });
      setCustomerSummary(summaryResponse.data || null);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const availableServices = useMemo(() => {
    const existing = new Set(
      (cart?.items || [])
        .filter((item) => item.itemType !== "PACKAGE")
        .map((item) => item.serviceId)
    );
    return refs.services.filter((service) => !existing.has(service.id));
  }, [cart?.items, refs.services]);
  // Mirrors the "Add Services" picker on job creation: category + search
  // filter over a checklist-style grid instead of a plain dropdown.
  const servicePickerCategories = useMemo(() => {
    const seen = new Map();
    availableServices.forEach((service) => {
      const categoryId = service.mainService?.id || service.mainServiceId || "";
      const categoryName =
        service.mainService?.name || service.mainServiceName || "Other";
      if (categoryId && !seen.has(categoryId)) {
        seen.set(categoryId, categoryName);
      }
    });
    return [...seen.entries()].map(([catId, name]) => ({ id: catId, name }));
  }, [availableServices]);
  const servicePickerVisibleServices = useMemo(() => {
    const term = servicePickerSearch.trim().toLowerCase();
    return availableServices.filter((service) => {
      const categoryId = service.mainService?.id || service.mainServiceId || "";
      if (servicePickerCategoryId && categoryId !== servicePickerCategoryId) {
        return false;
      }
      return !term || service.name.toLowerCase().includes(term);
    });
  }, [availableServices, servicePickerCategoryId, servicePickerSearch]);
  const availablePackages = useMemo(() => {
    const existing = new Set(
      (cart?.items || [])
        .filter((item) => item.itemType === "PACKAGE")
        .map((item) => item.packageId)
    );
    const standaloneServices = new Set(
      (cart?.items || [])
        .filter((item) => item.itemType !== "PACKAGE" && item.serviceId)
        .map((item) => item.serviceId)
    );
    return (refs.packages || []).filter(
      (servicePackage) =>
        !existing.has(servicePackage.id) &&
        !(servicePackage.items || []).some((item) =>
          standaloneServices.has(item.serviceId)
        )
    );
  }, [cart?.items, refs.packages]);
  const availableProducts = useMemo(() => {
    const existing = new Set(
      (cart?.items || [])
        .filter((item) => item.itemType === "PRODUCT")
        .map((item) => item.productId)
    );
    return (refs.products || []).filter(
      (product) => !existing.has(product.id)
    );
  }, [cart?.items, refs.products]);
  const standaloneServiceItems = useMemo(
    () =>
      (cart?.items || []).filter(
        (item) => item.itemType !== "PACKAGE" && item.serviceId
      ),
    [cart?.items]
  );
  const selectedCustomServices = useMemo(
    () =>
      standaloneServiceItems.filter((item) =>
        customPackage.serviceIds.includes(item.serviceId)
      ),
    [customPackage.serviceIds, standaloneServiceItems]
  );
  const selectedCustomTotal = selectedCustomServices.reduce(
    (sum, item) => sum + Number(item.price || 0),
    0
  );

  const run = async (action) => {
    setWorking(true);
    setError("");
    try {
      await action();
      await load();
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setWorking(false);
    }
  };

  const addServiceFromPicker = (pickedServiceId) =>
    run(() =>
      salonApi.jobCarts.addItem(id, {
        itemType: "SERVICE",
        serviceId: pickedServiceId,
      })
    );

  const save = () => {
    const startTime = new Date(form.startTime);
    if (Number.isNaN(startTime.getTime()) || startTime < new Date()) {
      setError("Choose a start time from now onward.");
      return;
    }
    run(() =>
      salonApi.jobCarts.update(id, {
        customerName: form.customerName,
        phone: form.phone,
        startTime: startTime.toISOString(),
        staffId: form.staffId || null,
        bookingNote: form.bookingNote || null,
      })
    );
  };

  const confirm = async () => {
    setWorking(true);
    setError("");
    try {
      await salonApi.jobCarts.confirm(id, {
        ...billingForm,
        discountAmount: Number(billingForm.discountAmount || 0),
        billingNote: billingForm.billingNote || null,
        ...(billingForm.status === "DRAFT" || !paymentRows.length
          ? {}
          : { payments: paymentRows }),
      });
      setConfirmOpen(false);
      await load();
    } catch (confirmError) {
      // A retry after the server already committed reports the cart as no
      // longer active. The bill did go through, so show it instead of an error.
      if (/not active|already|mutable/i.test(confirmError.message || "")) {
        setConfirmOpen(false);
        await load();
      } else {
        setError(confirmError.message);
      }
    } finally {
      setWorking(false);
    }
  };

  const cancel = () => {
    if (!window.confirm("Cancel this active job cart?")) return;
    run(() => salonApi.jobCarts.cancel(id));
  };

  const canApplyCoupon = [
    "SUPER_ADMIN",
    "SALON_ADMIN",
    "RECEPTIONIST",
  ].includes(user?.role);
  const canOpenInvoice = [
    "SUPER_ADMIN",
    "SALON_ADMIN",
    "RECEPTIONIST",
  ].includes(user?.role);
  const active = cart?.status === "ACTIVE";
  const invoice = cart?.invoice;
  const subtotalAmount = Number(invoice?.subtotalAmount || 0);
  const manualDiscount = active ? Number(billingForm.discountAmount || 0) : 0;
  const membershipPercent = Number(cart?.customer?.membership?.discountPercentage || 0);
  const serviceGstRate = Number(cart?.salon?.serviceGstRate || 0);
  const productGstRate = Number(cart?.salon?.productGstRate || 0);
  const gstApplies =
    Boolean(cart?.salon?.gstEnabled) &&
    billingForm.invoiceType === "GST_INVOICE";
  const productGross = (invoice?.items || [])
    .filter((item) => item.itemType === "PRODUCT")
    .reduce(
      (sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0),
      0
    );
  // Products are retail: the membership never discounts them. Services and
  // package sales are the eligible base, matching calculateInvoiceGst.
  const membershipEligible = Math.max(subtotalAmount - productGross, 0);
  const membershipDiscount = active
    ? Math.max(
        Math.min(
          membershipEligible * (membershipPercent / 100),
          membershipEligible - manualDiscount
        ),
        0
      )
    : Number(invoice?.membershipDiscountAmount || 0);
  const discountTotal = active
    ? Math.min(manualDiscount + membershipDiscount, subtotalAmount)
    : Number(invoice?.discountAmount || 0);
  // Membership comes off services only; the manual discount still spreads pro
  // rata across every line the way the server allocates it.
  const generalDiscount = Math.max(discountTotal - membershipDiscount, 0);
  const productTaxable = active
    ? Math.max(
        productGross -
          (subtotalAmount > 0
            ? (productGross / subtotalAmount) * generalDiscount
            : 0),
        0
      )
    : Number(invoice?.productTaxableAmount || 0);
  const taxableAmount = active
    ? Math.max(subtotalAmount - discountTotal, 0)
    : Number(invoice?.serviceTaxableAmount || 0) + productTaxable;
  const serviceTaxable = active
    ? Math.max(taxableAmount - productTaxable, 0)
    : Number(invoice?.serviceTaxableAmount || 0);
  const serviceTax = active
    ? gstApplies
      ? (serviceTaxable * serviceGstRate) / 100
      : 0
    : Number(invoice?.serviceGstAmount || 0);
  const productTax = active
    ? gstApplies
      ? (productTaxable * productGstRate) / 100
      : 0
    : Number(invoice?.productGstAmount || 0);
  const taxAmount = active
    ? serviceTax + productTax
    : Number(invoice?.taxAmount || 0);
  const grossPayable = taxableAmount + taxAmount;
  // Counter bills settle in whole rupees, so the server rounds the payable.
  const payableAmount = active
    ? Math.round(grossPayable)
    : Number(invoice?.totalAmount || 0);
  const roundOffAmount = active
    ? payableAmount - grossPayable
    : Number(invoice?.roundOffAmount || 0);

  const paymentRows = payments
    .filter((row) => Number(row.amount) > 0)
    .map((row) => ({
      method: row.method,
      amount: Number(row.amount),
      ...(row.customerMembershipId
        ? { customerMembershipId: row.customerMembershipId }
        : {}),
    }));
  const collectedAmount = paymentRows.reduce((sum, row) => sum + row.amount, 0);
  const dueAmount = Math.max(payableAmount - collectedAmount, 0);
  const walletBalance = Number(
    customerSummary?.membership?.walletBalance ??
      cart?.customer?.membership?.walletBalance ??
      0
  );
  const walletRequested = paymentRows
    .filter((row) => row.method === "MEMBERSHIP_WALLET")
    .reduce((sum, row) => sum + row.amount, 0);
  const walletShort = walletRequested > walletBalance;
  const overCollected = collectedAmount > payableAmount + 0.001;

  // A cart can both spend an existing package and sell a new one, so the two
  // are listed apart on the receipt.
  const usedPackages = (cart?.packageRedemptions || []).filter(
    (usage) => usage.status !== "CANCELLED"
  );
  const soldPackages = (invoice?.items || []).filter(
    (item) => item.itemType === "PACKAGE"
  );

  const setPaymentRow = (index, key, value) =>
    setPayments((current) =>
      current.map((row, position) =>
        position === index ? { ...row, [key]: value } : row
      )
    );
  const packageCoveredAmount = (cart?.packageRedemptions || [])
    .filter((usage) => usage.status !== "CANCELLED")
    .flatMap((usage) => usage.items || [])
    .reduce(
      (total, item) =>
        total + Number(item.priceSnapshot || 0) * Number(item.quantity || 0),
      0
    );

  const setRedemptionValue = (balanceId, key, value) =>
    setRedemptionSelections((current) => ({
      ...current,
      [balanceId]: {
        ...(current[balanceId] || {}),
        [key]: value,
      },
    }));

  const redeemPackage = (customerPackage) =>
    run(async () => {
      const items = (customerPackage.serviceBalances || [])
        .map((balance) => {
          const selected = redemptionSelections[balance.balanceId] || {};
          return {
            serviceId: balance.serviceId,
            quantity: Number(selected.quantity || 0),
            ...(selected.staffId ? { staffId: selected.staffId } : {}),
          };
        })
        .filter((item) => item.quantity > 0);
      if (!items.length) {
        throw new Error("Choose at least one package service to redeem");
      }
      await salonApi.jobCarts.addRedemption(id, {
        customerPackageId: customerPackage.customerPackageId,
        items,
      });
      setRedemptionSelections({});
    });

  const toggleCustomPackageService = (serviceId) =>
    setCustomPackage((current) => ({
      ...current,
      serviceIds: current.serviceIds.includes(serviceId)
        ? current.serviceIds.filter((id) => id !== serviceId)
        : [...current.serviceIds, serviceId],
    }));

  const createCustomPackage = () =>
    run(async () => {
      if (!customPackage.serviceIds.length) {
        throw new Error("Choose at least one service for the custom package");
      }
      if (!customPackage.name.trim()) {
        throw new Error("Enter a custom package name");
      }
      const usageLimit = Number(customPackage.usageLimit || 1);
      if (!Number.isInteger(usageLimit) || usageLimit < 1 || usageLimit > 100) {
        throw new Error("Enter a usage limit from 1 to 100");
      }
      await salonApi.packages.createCustomFromCart({
        jobCartId: id,
        serviceIds: customPackage.serviceIds,
        items: customPackage.serviceIds.map((serviceId) => ({
          serviceId,
          quantity: usageLimit,
        })),
        name: customPackage.name,
        specialPrice: Number(customPackage.specialPrice || selectedCustomTotal),
        validityDays: Number(customPackage.validityDays || 30),
        ...(packageStaffId ? { soldByStaffId: packageStaffId } : {}),
      });
      setCustomPackage({
        serviceIds: [],
        name: "",
        specialPrice: "",
        validityDays: 30,
        usageLimit: 1,
      });
    });

  return (
    <PageShell
      title={cart ? `Job Cart ${cart.jobCartId}` : "Job Cart"}
      description={
        cart
          ? `${cart.customer?.name || "Walk-in"} • ${formatDate(
              cart.startTime,
              true
            )}`
          : "Walk-in appointment and draft invoice"
      }
      tools={
        <>
          <Button color="light" outline onClick={() => navigate("/job-carts")}>
            <Icon name="arrow-left" /> Back
          </Button>
          {cart && <StatusBadge value={cart.status} />}
        </>
      }
    >
      <ToastMessage message={error} clear={setError} />
      {loading && !cart ? (
        <div className="text-center py-5">
          <Spinner color="primary" />
        </div>
      ) : cart ? (
        <Row className="g-4">
          <Col lg="8">
            <div className="card card-bordered mb-4">
              <div className="card-inner">
                <div className="d-flex justify-content-between align-items-center mb-4">
                  <h5 className="mb-0">Customer & Schedule</h5>
                  <span className="text-soft">
                    {cart.branch?.name || "No branch"}
                  </span>
                </div>
                <Row>
                  <Col md="6">
                    <FormGroup>
                      <Label>Customer Name</Label>
                      <Input
                        disabled={!active}
                        value={form.customerName}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            customerName: event.target.value,
                          }))
                        }
                      />
                    </FormGroup>
                  </Col>
                  <Col md="6">
                    <FormGroup>
                      <Label>Phone Number</Label>
                      <Input
                        disabled={!active}
                        value={form.phone}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            phone: event.target.value,
                          }))
                        }
                      />
                    </FormGroup>
                  </Col>
                </Row>
                <Row>
                  <Col md="6">
                    <FormGroup>
                      <Label>Date & Start Time</Label>
                      <Input
                        type="datetime-local"
                        min={minDateTimeInput()}
                        disabled={!active}
                        value={form.startTime}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            startTime: event.target.value,
                          }))
                        }
                      />
                    </FormGroup>
                  </Col>
                  <Col md="6">
                    <FormGroup>
                      <Label>Staff (optional)</Label>
                      <Input
                        type="select"
                        disabled={!active}
                        value={form.staffId}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            staffId: event.target.value,
                          }))
                        }
                      >
                        <option value="">Unassigned</option>
                        {refs.staff.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.name} — {member.jobRole}
                          </option>
                        ))}
                      </Input>
                    </FormGroup>
                  </Col>
                </Row>
                <FormGroup>
                  <Label>Note</Label>
                  <Input
                    type="textarea"
                    rows="2"
                    disabled={!active}
                    value={form.bookingNote}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        bookingNote: event.target.value,
                      }))
                    }
                  />
                </FormGroup>
                {active && (
                  <Button color="primary" outline disabled={working} onClick={save}>
                    Save Details
                  </Button>
                )}
              </div>
            </div>

            <div className="card card-bordered">
              <div className="card-inner">
                <h5>Services, Packages & Products</h5>
                {active && standaloneServiceItems.length > 0 && (
                  <div className="border rounded p-3 mb-4">
                    <h6>Create Customer Custom Package</h6>
                    <Row className="g-2">
                      <Col md="3">
                        <Label className="form-label">Package name</Label>
                        <Input
                          placeholder="Package name"
                          value={customPackage.name}
                          onChange={(event) =>
                            setCustomPackage((current) => ({
                              ...current,
                              name: event.target.value,
                            }))
                          }
                        />
                      </Col>
                      <Col md="2">
                        <Label className="form-label">Price</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder={`Price ${formatMoney(selectedCustomTotal)}`}
                          value={customPackage.specialPrice}
                          onChange={(event) =>
                            setCustomPackage((current) => ({
                              ...current,
                              specialPrice: event.target.value,
                            }))
                          }
                        />
                      </Col>
                      <Col md="2">
                        <Label className="form-label">Validity days</Label>
                        <Input
                          type="number"
                          min="1"
                          value={customPackage.validityDays}
                          onChange={(event) =>
                            setCustomPackage((current) => ({
                              ...current,
                              validityDays: event.target.value,
                            }))
                          }
                        />
                      </Col>
                      <Col md="2">
                        <Label className="form-label">Usage limit</Label>
                        <Input
                          type="number"
                          min="1"
                          max="100"
                          step="1"
                          value={customPackage.usageLimit}
                          onChange={(event) =>
                            setCustomPackage((current) => ({
                              ...current,
                              usageLimit: event.target.value,
                            }))
                          }
                        />
                      </Col>
                      <Col md="2">
                        <Label className="form-label d-none d-md-block">&nbsp;</Label>
                        <Button
                          color="primary"
                          outline
                          disabled={working || !customPackage.serviceIds.length}
                          onClick={createCustomPackage}
                        >
                          Create
                        </Button>
                      </Col>
                    </Row>
                    <div className="mt-3">
                      {standaloneServiceItems.map((item) => (
                        <div key={item.id} className="form-check mb-1">
                          <Input
                            type="checkbox"
                            id={`custom-package-service-${item.serviceId}`}
                            checked={customPackage.serviceIds.includes(
                              item.serviceId
                            )}
                            onChange={() =>
                              toggleCustomPackageService(item.serviceId)
                            }
                          />
                          <Label
                            className="form-check-label"
                            htmlFor={`custom-package-service-${item.serviceId}`}
                          >
                            {item.serviceName} - {formatMoney(item.price)}
                          </Label>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {active && (
                  <div className="mb-4">
                    <Button
                      color="primary"
                      outline
                      disabled={working}
                      onClick={() => setServicePickerOpen(true)}
                    >
                      <Icon name="plus" /> Add Service
                    </Button>
                  </div>
                )}
                <Modal
                  isOpen={servicePickerOpen}
                  toggle={() => setServicePickerOpen(false)}
                  centered
                  size="xl"
                  contentClassName="border-0"
                >
                  <ModalHeader toggle={() => setServicePickerOpen(false)}>
                    Add Services
                  </ModalHeader>
                  <ModalBody>
                    <Row className="g-3 mb-3">
                      <Col md="6">
                        <Label className="mb-1">Category</Label>
                        <Input
                          type="select"
                          value={servicePickerCategoryId}
                          onChange={(event) =>
                            setServicePickerCategoryId(event.target.value)
                          }
                        >
                          <option value="">All services</option>
                          {servicePickerCategories.map((category) => (
                            <option key={category.id} value={category.id}>
                              {category.name}
                            </option>
                          ))}
                        </Input>
                      </Col>
                      <Col md="6">
                        <Label className="mb-1">Search</Label>
                        <Input
                          type="search"
                          placeholder="Search services"
                          value={servicePickerSearch}
                          onChange={(event) =>
                            setServicePickerSearch(event.target.value)
                          }
                        />
                      </Col>
                    </Row>
                    <div
                      className="border rounded"
                      style={{ maxHeight: 380, overflowY: "auto" }}
                    >
                      {servicePickerVisibleServices.length === 0 ? (
                        <div className="text-soft text-center py-4">
                          No services match this search
                        </div>
                      ) : (
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns:
                              "repeat(auto-fit, minmax(280px, 1fr))",
                          }}
                        >
                          {servicePickerVisibleServices.map((service) => (
                            <div key={service.id} style={{ minWidth: 0 }}>
                              <button
                                type="button"
                                className="btn d-flex align-items-center justify-content-between gap-2 px-3 py-2 border-bottom mb-0 h-100 w-100 text-start bg-transparent"
                                style={{ cursor: "pointer", minWidth: 0 }}
                                disabled={working}
                                onClick={() => addServiceFromPicker(service.id)}
                              >
                                <span
                                  className="text-truncate"
                                  style={{ minWidth: 0 }}
                                >
                                  <span className="d-block text-truncate">
                                    {service.name}
                                  </span>
                                  <small className="text-soft">
                                    {service.mainService?.name ||
                                      service.mainServiceName ||
                                      "Other"}{" "}
                                    - {formatMoney(service.price)}
                                  </small>
                                </span>
                                <Icon
                                  name="plus-circle"
                                  className="text-primary flex-shrink-0"
                                />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="d-flex justify-content-between align-items-center mt-3">
                      <span className="text-soft">
                        {standaloneServiceItems.length} in cart
                      </span>
                      <Button
                        color="primary"
                        type="button"
                        onClick={() => setServicePickerOpen(false)}
                      >
                        Done
                      </Button>
                    </div>
                  </ModalBody>
                </Modal>
                {active && (
                  <div className="row g-2 mb-4">
                    <div className="col-md-6">
                      <Input
                        type="select"
                        value={packageId}
                        onChange={(event) => setPackageId(event.target.value)}
                      >
                        <option value="">Select a package</option>
                        {availablePackages.map((servicePackage) => (
                          <option
                            key={servicePackage.id}
                            value={servicePackage.id}
                          >
                            {servicePackage.name} —{" "}
                            {formatMoney(servicePackage.specialPrice)}
                          </option>
                        ))}
                      </Input>
                    </div>
                    <div className="col-md-4">
                      <Input
                        type="select"
                        value={packageStaffId}
                        onChange={(event) =>
                          setPackageStaffId(event.target.value)
                        }
                      >
                        <option value="">Sold by (optional)</option>
                        {refs.staff.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.name}
                          </option>
                        ))}
                      </Input>
                    </div>
                    <div className="col-md-2 d-grid">
                      <Button
                        color="primary"
                        outline
                        disabled={!packageId || working}
                        onClick={() =>
                          run(async () => {
                            await salonApi.jobCarts.addItem(id, {
                              itemType: "PACKAGE",
                              packageId,
                              ...(packageStaffId
                                ? { staffId: packageStaffId }
                                : {}),
                            });
                            setPackageId("");
                            setPackageStaffId("");
                          })
                        }
                      >
                        + Package
                      </Button>
                    </div>
                  </div>
                )}
                {active && (
                  <div className="row g-2 mb-4">
                    <div className="col-md-4">
                      <Input
                        type="select"
                        value={productId}
                        onChange={(event) => setProductId(event.target.value)}
                      >
                        <option value="">
                          {refs.products?.length
                            ? "Select a product"
                            : "No retail products available"}
                        </option>
                        {availableProducts.map((product) => (
                          <option key={product.id} value={product.id}>
                            {product.name} — {formatMoney(product.sellingPrice)}{" "}
                            ({product.currentStock} {product.unit} left)
                          </option>
                        ))}
                      </Input>
                    </div>
                    <div className="col-md-2">
                      <Input
                        type="number"
                        min="1"
                        step="1"
                        placeholder="Qty"
                        value={productQuantity}
                        onChange={(event) =>
                          setProductQuantity(event.target.value)
                        }
                      />
                    </div>
                    <div className="col-md-4">
                      <Input
                        type="select"
                        value={productStaffId}
                        onChange={(event) =>
                          setProductStaffId(event.target.value)
                        }
                      >
                        <option value="">Sold by (optional)</option>
                        {refs.staff.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.name}
                          </option>
                        ))}
                      </Input>
                    </div>
                    <div className="col-md-2 d-grid">
                      <Button
                        color="primary"
                        outline
                        disabled={!productId || working}
                        onClick={() =>
                          run(async () => {
                            const quantity = Number(productQuantity || 1);
                            if (!Number.isInteger(quantity) || quantity < 1) {
                              throw new Error("Enter a whole quantity of 1 or more");
                            }
                            await salonApi.jobCarts.addItem(id, {
                              itemType: "PRODUCT",
                              productId,
                              quantity,
                              ...(productStaffId
                                ? { staffId: productStaffId }
                                : {}),
                            });
                            setProductId("");
                            setProductStaffId("");
                            setProductQuantity(1);
                          })
                        }
                      >
                        + Product
                      </Button>
                    </div>
                  </div>
                )}
                <div className="table-responsive">
                  <table className="table table-tranx">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Duration</th>
                        <th className="text-end">Price</th>
                        {active && <th className="text-end">Action</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {cart.items.length ? (
                        cart.items.map((item) => (
                          <tr key={item.id}>
                            <td>
                              {item.serviceName}
                              {item.itemType === "PACKAGE" && (
                                <div className="small text-primary">
                                  Package
                                  {item.soldByStaff?.name
                                    ? ` • Sold by ${item.soldByStaff.name}`
                                    : ""}
                                </div>
                              )}
                              {item.itemType === "PRODUCT" && (
                                <div className="small text-primary">
                                  Product × {item.quantity}
                                  {item.soldByStaff?.name
                                    ? ` • Sold by ${item.soldByStaff.name}`
                                    : ""}
                                </div>
                              )}
                              {item.itemType === "SERVICE" && item.staff?.name && (
                                <div className="small text-primary">
                                  Staff: {item.staff.name}
                                </div>
                              )}
                            </td>
                            <td>
                              {item.itemType === "PACKAGE"
                                ? `${item.package?.validityDays || 0} days validity`
                                : item.itemType === "PRODUCT"
                                  ? `${item.quantity} ${item.product?.unit || "PCS"}`
                                  : `${item.durationValue || 0} ${(
                                      item.durationUnit || "MINUTES"
                                    ).toLowerCase()}`}
                            </td>
                            <td className="text-end">
                              {formatMoney(
                                item.itemType === "PRODUCT"
                                  ? Number(item.price) * Number(item.quantity)
                                  : item.price
                              )}
                            </td>
                            {active && (
                              <td className="text-end">
                                <Button
                                  color="danger"
                                  outline
                                  size="sm"
                                  disabled={working}
                                  onClick={() =>
                                    run(() =>
                                      salonApi.jobCarts.removeItem(id, item.id)
                                    )
                                  }
                                >
                                  Remove
                                </Button>
                              </td>
                            )}
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td
                            colSpan={active ? 4 : 3}
                            className="text-center text-soft py-4"
                          >
                            No services, packages or products added yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {(cart.packageRedemptions || []).length > 0 && (
                  <div className="mt-4">
                    <h6>Package-covered Services</h6>
                    {(cart.packageRedemptions || []).map((usage) => (
                      <div
                        key={usage.id}
                        className="border rounded p-3 mb-2"
                      >
                        <div className="d-flex justify-content-between gap-2">
                          <div>
                            <strong>
                              {usage.customerPackage?.packageNameSnapshot}
                            </strong>
                            <div className="small text-soft">
                              {usage.status}
                            </div>
                          </div>
                          {active && usage.status === "RESERVED" && (
                            <Button
                              color="danger"
                              outline
                              size="sm"
                              disabled={working}
                              onClick={() =>
                                run(() =>
                                  salonApi.jobCarts.removeRedemption(
                                    id,
                                    usage.id
                                  )
                                )
                              }
                            >
                              Remove
                            </Button>
                          )}
                        </div>
                        {(usage.items || []).map((item) => (
                          <div
                            key={item.id}
                            className="d-flex justify-content-between small mt-2"
                          >
                            <span>
                              {item.serviceNameSnapshot} × {item.quantity}
                              {item.staff?.name
                                ? ` • ${item.staff.name}`
                                : ""}
                            </span>
                            <strong>Package covered</strong>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Col>

          <Col lg="4">
            {customerSummary && (
              <div className="card card-bordered mb-4">
                <div className="card-inner">
                  <h5>Customer Insight</h5>
                  <Row className="g-2 small">
                    <Col xs="6">
                      <span className="text-soft">Last visit</span>
                      <div>{formatDate(customerSummary.lastVisitDate)}</div>
                    </Col>
                    <Col xs="6">
                      <span className="text-soft">Total visits</span>
                      <div>{customerSummary.totalVisits}</div>
                    </Col>
                    <Col xs="6">
                      <span className="text-soft">Loyalty points</span>
                      <div>{customerSummary.loyaltyPoints}</div>
                    </Col>
                    <Col xs="6">
                      <span className="text-soft">Wallet</span>
                      <div>{formatMoney(customerSummary.walletBalance)}</div>
                    </Col>
                    <Col xs="6">
                      <span className="text-soft">Outstanding</span>
                      <div>
                        {formatMoney(customerSummary.outstandingBalance)}
                      </div>
                    </Col>
                    <Col xs="6">
                      <span className="text-soft">Membership</span>
                      <div>
                        {customerSummary.membershipName || "None"}
                        {customerSummary.membershipExpiresAt
                          ? `, Expire on ${formatDate(
                              customerSummary.membershipExpiresAt
                            )}`
                          : ""}
                        {customerSummary.membershipStatus &&
                        customerSummary.membershipStatus !== "ACTIVE"
                          ? ` (${customerSummary.membershipStatus})`
                          : ""}
                      </div>
                    </Col>
                  </Row>
                  <hr />
                  <div className="small mb-2">
                    <span className="text-soft">Preferred staff: </span>
                    {customerSummary.preferredStaff?.staffName || "Not known"}
                  </div>
                  <h6>Active Packages</h6>
                  {customerSummary.activePackages?.length ? (
                    customerSummary.activePackages.map((item) => (
                      <div
                        key={item.customerPackageId}
                        className="small border-bottom py-2"
                      >
                        <strong>{item.packageName}</strong>
                        <br />
                        Valid to {formatDate(item.validUntil)}
                        {item.soldByStaffName
                          ? ` • Sold by ${item.soldByStaffName}`
                          : ""}
                        {item.maxRedemptions !== null &&
                        item.maxRedemptions !== undefined
                          ? ` • ${item.remainingRedemptions} of ${item.maxRedemptions} redemptions left`
                          : ""}
                      </div>
                    ))
                  ) : (
                    <p className="small text-soft">No active packages.</p>
                  )}
                  {(customerSummary.activePackages || []).map((item) => (
                    <div
                      key={`${item.customerPackageId}-balances`}
                      className="small mb-3"
                    >
                      {(item.serviceBalances || []).map((balance) => (
                        <div
                          key={balance.balanceId}
                          className="border rounded p-2 mt-1"
                        >
                          <div className="d-flex justify-content-between">
                            <span>{balance.serviceName}</span>
                            <span>
                              {balance.usedQuantity}/{balance.includedQuantity}{" "}
                              used
                            </span>
                          </div>
                          <div className="text-soft">
                            {balance.remainingQuantity} remaining
                            {balance.reservedQuantity
                              ? ` • ${balance.reservedQuantity} reserved`
                              : ""}
                          </div>
                          {active &&
                            balance.remainingQuantity > 0 &&
                            (item.remainingRedemptions === null ||
                              item.remainingRedemptions === undefined ||
                              item.remainingRedemptions > 0) && (
                            <div className="row g-1 mt-1">
                              <div className="col-4">
                                <Input
                                  bsSize="sm"
                                  type="number"
                                  min="0"
                                  max={
                                    item.remainingRedemptions === null ||
                                    item.remainingRedemptions === undefined
                                      ? balance.remainingQuantity
                                      : Math.min(
                                          balance.remainingQuantity,
                                          item.remainingRedemptions
                                        )
                                  }
                                  placeholder="Qty"
                                  value={
                                    redemptionSelections[balance.balanceId]
                                      ?.quantity || ""
                                  }
                                  onChange={(event) =>
                                    setRedemptionValue(
                                      balance.balanceId,
                                      "quantity",
                                      event.target.value
                                    )
                                  }
                                />
                              </div>
                              <div className="col-8">
                                <Input
                                  bsSize="sm"
                                  type="select"
                                  value={
                                    redemptionSelections[balance.balanceId]
                                      ?.staffId || ""
                                  }
                                  onChange={(event) =>
                                    setRedemptionValue(
                                      balance.balanceId,
                                      "staffId",
                                      event.target.value
                                    )
                                  }
                                >
                                  <option value="">Staff optional</option>
                                  {refs.staff.map((member) => (
                                    <option key={member.id} value={member.id}>
                                      {member.name}
                                    </option>
                                  ))}
                                </Input>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                      {active &&
                        (item.remainingRedemptions === null ||
                          item.remainingRedemptions === undefined ||
                          item.remainingRedemptions > 0) &&
                        (item.serviceBalances || []).some(
                          (balance) => balance.remainingQuantity > 0
                        ) && (
                          <Button
                            className="mt-2"
                            size="sm"
                            color="primary"
                            outline
                            disabled={working}
                            onClick={() => redeemPackage(item)}
                          >
                            Redeem {item.packageName}
                          </Button>
                        )}
                    </div>
                  ))}
                  <h6 className="mt-3">Recent Invoices</h6>
                  {(customerSummary.recentInvoices || []).slice(0, 5).map(
                    (recent) => (
                      <Link
                        key={recent.invoiceId}
                        className="d-flex justify-content-between small py-1"
                        to={`/billing/invoices/${recent.invoiceId}`}
                      >
                        <span>{recent.invoiceCode}</span>
                        <span>{formatMoney(recent.totalAmount)}</span>
                      </Link>
                    )
                  )}
                  {customerSummary.recentInvoices?.length > 5 && (
                    <Link className="small d-inline-block mt-2" to="/billing">
                      View More Invoices
                    </Link>
                  )}
                </div>
              </div>
            )}
            <div className="card card-bordered mb-4">
              <div className="card-inner">
                <h5>Invoice Summary</h5>
                <div className="d-flex justify-content-between py-2 border-bottom">
                  <span>Paid services / packages / products</span>
                  <strong>{formatMoney(invoice?.subtotalAmount)}</strong>
                </div>
                <div className="d-flex justify-content-between py-2 border-bottom">
                  <span>Package-covered services</span>
                  <strong>{formatMoney(packageCoveredAmount)}</strong>
                </div>
                {membershipDiscount > 0 && (
                  <div className="d-flex justify-content-between py-2 border-bottom text-success">
                    <span>
                      Membership discount
                      {cart.customer?.membership?.name
                        ? ` (${cart.customer.membership.name})`
                        : ""}
                      {membershipPercent > 0 && (
                        <small className="text-soft d-block">
                          {membershipPercent}% on services and packages
                        </small>
                      )}
                    </span>
                    <strong>-{formatMoney(membershipDiscount)}</strong>
                  </div>
                )}
                <div className="d-flex justify-content-between py-2 border-bottom">
                  <span>Discount</span>
                  <strong>-{formatMoney(generalDiscount)}</strong>
                </div>
                <div className="d-flex justify-content-between py-2 border-bottom">
                  <span>Taxable value</span>
                  <strong>{formatMoney(taxableAmount)}</strong>
                </div>
                <div className="d-flex justify-content-between py-2 border-bottom">
                  <span>
                    Tax
                    {gstApplies && (
                      <small className="text-soft d-block">
                        Services {serviceGstRate}% • Products {productGstRate}%
                      </small>
                    )}
                  </span>
                  <strong>{formatMoney(taxAmount)}</strong>
                </div>
                {gstApplies && taxAmount > 0 && (
                  <>
                    <div className="d-flex justify-content-between py-1 small text-soft border-bottom">
                      <span>
                        Service tax on {formatMoney(serviceTaxable)} @{" "}
                        {serviceGstRate}%
                      </span>
                      <span>{formatMoney(serviceTax)}</span>
                    </div>
                    <div className="d-flex justify-content-between py-1 small text-soft border-bottom">
                      <span>
                        Product tax on {formatMoney(productTaxable)} @{" "}
                        {productGstRate}%
                      </span>
                      <span>{formatMoney(productTax)}</span>
                    </div>
                  </>
                )}
                <div className="d-flex justify-content-between py-2 border-bottom">
                  <span>Coupon</span>
                  <strong>
                    -{formatMoney(invoice?.couponDiscountAmount)}
                  </strong>
                </div>
                {Math.abs(roundOffAmount) >= 0.01 && (
                  <div className="d-flex justify-content-between py-2 border-bottom text-soft">
                    <span>Round off</span>
                    <strong>{formatMoney(roundOffAmount)}</strong>
                  </div>
                )}
                <div className="d-flex justify-content-between py-3 fs-5">
                  <span>Payable amount</span>
                  <strong>{formatMoney(payableAmount)}</strong>
                </div>
                <div className="small text-soft mb-3">
                  Membership: {cart.customer?.membership?.name || "None"}
                  <br />
                  Wallet: {formatMoney(cart.customer?.walletBalance)}
                  <br />
                  Loyalty points: {cart.customer?.loyaltyPoints || 0}
                </div>

                {active && (
                  <div className="border rounded p-3 mb-4">
                    <Row className="g-2">
                      <Col md="6">
                        <Label className="form-label">Invoice type</Label>
                        <Input
                          type="select"
                          value={billingForm.invoiceType}
                          onChange={(event) =>
                            setBillingForm((current) => ({
                              ...current,
                              invoiceType: event.target.value,
                            }))
                          }
                        >
                          <option value="BILL_OF_SUPPLY">Bill of supply</option>
                          <option value="GST_INVOICE">GST invoice</option>
                        </Input>
                      </Col>
                      <Col md="6">
                        <Label className="form-label">Initial status</Label>
                        <Input
                          type="select"
                          value={billingForm.status}
                          onChange={(event) =>
                            setBillingForm((current) => ({
                              ...current,
                              status: event.target.value,
                            }))
                          }
                        >
                          <option value="DRAFT">Draft (apply coupon before issuing)</option>
                          <option value="ISSUED">Issue immediately</option>
                        </Input>
                      </Col>
                      <Col md="6">
                        <Label className="form-label">Discount</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={billingForm.discountAmount}
                          onChange={(event) =>
                            setBillingForm((current) => ({
                              ...current,
                              discountAmount: event.target.value,
                            }))
                          }
                        />
                      </Col>
                      <Col md="6">
                        <Label className="form-label">Tax (auto)</Label>
                        <Input
                          plaintext
                          readOnly
                          className="ps-2"
                          value={
                            gstApplies
                              ? `Services ${serviceGstRate}% • Products ${productGstRate}%`
                              : cart.salon?.gstEnabled
                                ? "Not applied on bill of supply"
                                : "GST disabled for this salon"
                          }
                        />
                      </Col>
                      <Col xs="12">
                        <Label className="form-label">Billing note</Label>
                        <Input
                          type="textarea"
                          rows="3"
                          value={billingForm.billingNote}
                          onChange={(event) =>
                            setBillingForm((current) => ({
                              ...current,
                              billingNote: event.target.value,
                            }))
                          }
                        />
                        {membershipDiscount > 0 && (
                          <small className="text-soft">
                            Membership discount included: {formatMoney(membershipDiscount)}
                          </small>
                        )}
                      </Col>
                    </Row>
                  </div>
                )}

                {active && billingForm.status !== "DRAFT" && (
                  <div className="border rounded p-3 mb-4">
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <h6 className="mb-0">Payment</h6>
                      <span className="small text-soft">
                        Due {formatMoney(dueAmount)}
                      </span>
                    </div>
                    {payments.map((row, index) => (
                      <Row className="g-2 mb-2 align-items-end" key={index}>
                        <Col xs="6">
                          <Input
                            type="select"
                            value={row.method}
                            onChange={(event) =>
                              setPaymentRow(index, "method", event.target.value)
                            }
                          >
                            <option value="CASH">Cash</option>
                            <option value="CARD">Card</option>
                            <option value="UPI">UPI</option>
                            <option value="GPAY">GPay</option>
                            <option value="PAYTM">Paytm</option>
                            <option value="PHONEPE">PhonePe</option>
                            <option value="MEMBERSHIP_WALLET">
                              Membership{" "}
                              {cart.customer?.membership?.name
                                ? `(${cart.customer.membership.name})`
                                : "wallet"}
                            </option>
                            <option value="OTHER">Other</option>
                          </Input>
                        </Col>
                        <Col xs="4">
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="Amount"
                            value={row.amount}
                            onChange={(event) =>
                              setPaymentRow(index, "amount", event.target.value)
                            }
                          />
                        </Col>
                        <Col xs="2">
                          <Button
                            color="danger"
                            outline
                            className="w-100"
                            disabled={payments.length === 1}
                            onClick={() =>
                              setPayments((current) =>
                                current.filter((_, at) => at !== index)
                              )
                            }
                          >
                            <Icon name="trash" />
                          </Button>
                        </Col>
                      </Row>
                    ))}
                    <div className="d-flex gap-2 mb-2">
                      <Button
                        color="primary"
                        outline
                        size="sm"
                        disabled={payments.length >= 10}
                        onClick={() =>
                          setPayments((current) => [
                            ...current,
                            { method: "CASH", amount: "" },
                          ])
                        }
                      >
                        Add split
                      </Button>
                      <Button
                        color="primary"
                        outline
                        size="sm"
                        onClick={() =>
                          setPayments((current) =>
                            current.map((row, index) =>
                              index === 0
                                ? {
                                    ...row,
                                    amount: String(
                                      Math.max(
                                        payableAmount -
                                          current
                                            .filter((_, at) => at !== 0)
                                            .reduce(
                                              (sum, other) =>
                                                sum + Number(other.amount || 0),
                                              0
                                            ),
                                        0
                                      )
                                    ),
                                  }
                                : row
                            )
                          )
                        }
                      >
                        Fill balance
                      </Button>
                    </div>
                    <div className="small text-soft">
                      Collected {formatMoney(collectedAmount)} of{" "}
                      {formatMoney(payableAmount)}
                      {walletRequested > 0 && (
                        <>
                          <br />
                          Wallet available: {formatMoney(walletBalance)}
                        </>
                      )}
                    </div>
                    {walletShort && (
                      <Alert color="warning" className="mt-2 mb-0 py-2 small">
                        Wallet has only {formatMoney(walletBalance)}. Reduce it
                        and collect the rest by another method.
                      </Alert>
                    )}
                    {overCollected && (
                      <Alert color="danger" className="mt-2 mb-0 py-2 small">
                        Collected more than the payable amount.
                      </Alert>
                    )}
                    {!overCollected && dueAmount > 0 && collectedAmount > 0 && (
                      <Alert color="info" className="mt-2 mb-0 py-2 small">
                        {formatMoney(dueAmount)} will stay outstanding and the
                        invoice is marked partially paid.
                      </Alert>
                    )}
                  </div>
                )}

                {active && canApplyCoupon && (
                  <div className="mb-4">
                    <Label>Coupon</Label>
                    {!invoice?.couponId ? (
                      <div className="d-flex gap-2">
                        <Input
                          placeholder="Coupon code"
                          value={couponCode}
                          onChange={(event) =>
                            setCouponCode(event.target.value.toUpperCase())
                          }
                        />
                        <Button
                          color="primary"
                          outline
                          disabled={!couponCode.trim() || working}
                          onClick={() =>
                            run(() =>
                              salonApi.invoices.applyCoupon(
                                invoice.id,
                                couponCode
                              )
                            )
                          }
                        >
                          Apply
                        </Button>
                      </div>
                    ) : (
                      <Button
                        color="danger"
                        outline
                        disabled={working}
                        onClick={() =>
                          run(() =>
                            salonApi.invoices.removeCoupon(invoice.id)
                          )
                        }
                      >
                        Remove {invoice.couponCodeSnapshot}
                      </Button>
                    )}
                  </div>
                )}

                {active ? (
                  <div className="d-grid gap-2">
                    <Button
                      color="success"
                      disabled={
                        working ||
                        !cart.items.length ||
                        overCollected ||
                        walletShort
                      }
                      onClick={() => setConfirmOpen(true)}
                    >
                      {working && <Spinner size="sm" className="me-1" />}
                      Confirm & Bill
                    </Button>
                    <Button
                      color="danger"
                      outline
                      disabled={working}
                      onClick={cancel}
                    >
                      Cancel Job Cart
                    </Button>
                  </div>
                ) : invoice ? (
                  <div className="border rounded p-3 mb-3">
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <h6 className="mb-0">Receipt</h6>
                      <StatusBadge status={invoice.paymentStatus} />
                    </div>
                    <div className="small text-soft mb-2">
                      {invoice.invoiceCode}
                      {invoice.issuedAt ? ` • ${formatDate(invoice.issuedAt)}` : ""}
                    </div>
                    {(invoice.items || []).map((item) => (
                      <div
                        className="d-flex justify-content-between small"
                        key={item.id}
                      >
                        <span>
                          {item.serviceName || item.description}
                          {item.quantity > 1 ? ` x${item.quantity}` : ""}
                          {Number(item.taxAmount) > 0 && (
                            <span className="text-soft">
                              {" "}
                              (+{formatMoney(item.taxAmount)} @{" "}
                              {Number(item.taxPercent)}%)
                            </span>
                          )}
                        </span>
                        <span>{formatMoney(item.lineTotal)}</span>
                      </div>
                    ))}
                    <hr className="my-2" />
                    <div className="d-flex justify-content-between small">
                      <span>Subtotal</span>
                      <span>{formatMoney(invoice.subtotalAmount)}</span>
                    </div>
                    {Number(invoice.membershipDiscountAmount) > 0 && (
                      <div className="d-flex justify-content-between small text-success">
                        <span>
                          Membership discount
                          {cart.customer?.membership?.name
                            ? ` (${cart.customer.membership.name})`
                            : ""}
                        </span>
                        <span>
                          -{formatMoney(invoice.membershipDiscountAmount)}
                        </span>
                      </div>
                    )}
                    {Number(invoice.serviceGstAmount) > 0 && (
                      <div className="d-flex justify-content-between small">
                        <span>Service tax</span>
                        <span>{formatMoney(invoice.serviceGstAmount)}</span>
                      </div>
                    )}
                    {Number(invoice.productGstAmount) > 0 && (
                      <div className="d-flex justify-content-between small">
                        <span>Product tax</span>
                        <span>{formatMoney(invoice.productGstAmount)}</span>
                      </div>
                    )}
                    {Math.abs(Number(invoice.roundOffAmount || 0)) >= 0.01 && (
                      <div className="d-flex justify-content-between small text-soft">
                        <span>Round off</span>
                        <span>{formatMoney(invoice.roundOffAmount)}</span>
                      </div>
                    )}
                    <div className="d-flex justify-content-between fw-bold">
                      <span>Total</span>
                      <span>{formatMoney(invoice.totalAmount)}</span>
                    </div>
                    {(invoice.payments || []).map((payment) => (
                      <div
                        className="d-flex justify-content-between small"
                        key={payment.id}
                      >
                        <span className="text-capitalize">
                          {payment.method === "MEMBERSHIP_WALLET"
                            ? "Membership"
                            : payment.method.replace(/_/g, " ").toLowerCase()}
                          {payment.method === "MEMBERSHIP_WALLET" &&
                          cart.customer?.membership?.name
                            ? ` — ${cart.customer.membership.name}`
                            : ""}
                        </span>
                        <span>{formatMoney(payment.amount)}</span>
                      </div>
                    ))}
                    {Number(invoice.balanceAmount) > 0 && (
                      <div className="d-flex justify-content-between small text-danger">
                        <span>Outstanding</span>
                        <span>{formatMoney(invoice.balanceAmount)}</span>
                      </div>
                    )}
                    {usedPackages.length > 0 && (
                      <>
                        <hr className="my-2" />
                        <div className="small fw-bold mb-1">Packages used</div>
                        {usedPackages.map((usage) => (
                          <div className="small text-soft" key={usage.id}>
                            {usage.customerPackage?.packageNameSnapshot}
                            {(usage.items || []).map((item) => (
                              <div key={item.id}>
                                {item.serviceNameSnapshot} x{item.quantity}
                                {item.remainingQuantity != null
                                  ? ` — ${item.remainingQuantity} left`
                                  : ""}
                              </div>
                            ))}
                          </div>
                        ))}
                      </>
                    )}
                    {soldPackages.length > 0 && (
                      <>
                        <hr className="my-2" />
                        <div className="small fw-bold mb-1">Packages sold</div>
                        {soldPackages.map((item) => (
                          <div className="small text-soft" key={item.id}>
                            {item.serviceName} — {formatMoney(item.lineTotal)}
                          </div>
                        ))}
                      </>
                    )}
                    {canOpenInvoice && (
                      <Link
                        to={`/billing/invoices/${invoice.id}`}
                        className="d-block mt-3"
                      >
                        <Button color="primary" block>
                          Open Invoice / Payment
                        </Button>
                      </Link>
                    )}
                  </div>
                ) : invoice && canOpenInvoice ? (
                  <Link to={`/billing/invoices/${invoice.id}`}>
                    <Button color="primary" block>
                      {cart.status === "CANCELLED"
                        ? "Open Invoice"
                        : "Open Invoice / Payment"}
                    </Button>
                  </Link>
                ) : invoice ? (
                  <p className="text-soft small mb-0">
                    Invoice issued. Payment access follows the existing billing
                    role policy.
                  </p>
                ) : null}
              </div>
            </div>
          </Col>
        </Row>
      ) : null}

      <Modal
        isOpen={confirmOpen}
        toggle={() => !working && setConfirmOpen(false)}
        size="md"
      >
        <ModalHeader toggle={() => !working && setConfirmOpen(false)}>
          End job & bill
        </ModalHeader>
        <ModalBody>
          <p className="text-soft">
            This completes the appointment, deducts consumables and stock, uses
            any reserved package sessions and issues the invoice.
          </p>
          <div className="border rounded p-3 mb-3">
            <div className="d-flex justify-content-between">
              <span>Subtotal</span>
              <span>{formatMoney(subtotalAmount)}</span>
            </div>
            {membershipDiscount > 0 && (
              <div className="d-flex justify-content-between text-success">
                <span>
                  Membership discount
                  {cart?.customer?.membership?.name
                    ? ` (${cart.customer.membership.name})`
                    : ""}
                </span>
                <span>-{formatMoney(membershipDiscount)}</span>
              </div>
            )}
            {manualDiscount > 0 && (
              <div className="d-flex justify-content-between text-success">
                <span>Discount</span>
                <span>-{formatMoney(manualDiscount)}</span>
              </div>
            )}
            {taxAmount > 0 && (
              <div className="d-flex justify-content-between">
                <span>Tax</span>
                <span>{formatMoney(taxAmount)}</span>
              </div>
            )}
            {Math.abs(roundOffAmount) >= 0.01 && (
              <div className="d-flex justify-content-between text-soft">
                <span>Round off</span>
                <span>{formatMoney(roundOffAmount)}</span>
              </div>
            )}
            <hr className="my-2" />
            <div className="d-flex justify-content-between fw-bold">
              <span>Payable</span>
              <span>{formatMoney(payableAmount)}</span>
            </div>
            {paymentRows.map((row, index) => (
              <div
                className="d-flex justify-content-between small text-soft"
                key={index}
              >
                <span>{row.method.replace(/_/g, " ").toLowerCase()}</span>
                <span>{formatMoney(row.amount)}</span>
              </div>
            ))}
            {dueAmount > 0 && (
              <div className="d-flex justify-content-between text-danger">
                <span>Outstanding</span>
                <span>{formatMoney(dueAmount)}</span>
              </div>
            )}
          </div>
          {billingForm.status === "DRAFT" && (
            <Alert color="warning" className="py-2 small">
              Saved as a draft, so no payment is taken now.
            </Alert>
          )}
          <div className="d-flex gap-2 justify-content-end">
            <Button
              color="light"
              disabled={working}
              onClick={() => setConfirmOpen(false)}
            >
              Keep job open
            </Button>
            <Button color="success" disabled={working} onClick={confirm}>
              {working && <Spinner size="sm" className="me-1" />}
              End job & bill
            </Button>
          </div>
        </ModalBody>
      </Modal>
    </PageShell>
  );
};

export default JobCartDetails;
