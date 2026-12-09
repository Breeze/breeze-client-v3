import { Entity, EntityQuery, EntityType, MetadataStore, Predicate, breeze, MergeStrategy, DataProperty, NavigationProperty, core, QueryOptions, EntityManager, EntityKey, FetchStrategy, EntityState } from '../../src/breeze';
import { TestFns } from '../test-fns';
import { Category, Customer, Employee, EmployeeTerritory, Order, Role, registerModelClasses } from '../model';

TestFns.initServerEnv();

beforeAll(async () => {
  await TestFns.initDefaultMetadataStore();
  // Types the queries below; see test/model/README.md. The unregistered default-constructor
  // path has its own coverage in test/unit/unregistered-types.spec.ts.
  registerModelClasses(TestFns.defaultMetadataStore);

});

describe("Query Misc", () => {

  test("queryOptions using", () => {
    let qo = QueryOptions.defaultInstance;
    expect(qo.fetchStrategy).toBe(FetchStrategy.FromServer);
    expect(qo.mergeStrategy).toBe(MergeStrategy.PreserveChanges);
    qo = qo.using(FetchStrategy.FromLocalCache);
    expect(qo.fetchStrategy).toBe(FetchStrategy.FromLocalCache);
    qo = qo.using({ mergeStrategy: MergeStrategy.OverwriteChanges });
    expect(qo.mergeStrategy).toBe(MergeStrategy.OverwriteChanges);
  });

  test("getEntities after query", async () => {
    expect.hasAssertions();
    const em1 = TestFns.newEntityManager();
    const query = breeze.EntityQuery.from(Category);
    const qr1 = await em1.executeQuery(query);
    expect(qr1.results.length).toBeGreaterThan(0);
    const ents = em1.getEntities();
    expect(ents.length).toBe(qr1.results.length);
  });

  // For https://github.com/Breeze/breeze.server.net/issues/198
  test("nullable int with in", async () => {
    expect.hasAssertions();
    const em1 = TestFns.newEntityManager();
    const query = breeze.EntityQuery.from(Order).where("employeeID", "in", [1,2,null]);
    const qr1 = await em1.executeQuery(query);
    expect(qr1.results.length).toBeGreaterThan(0);
    const ents = em1.getEntities();
    expect(ents.length).toBe(qr1.results.length);
  });

  // For https://github.com/Breeze/breeze.server.net/issues/199
  test("enums with in", async () => {
    expect.hasAssertions();
    const em1 = TestFns.newEntityManager();
    // roleType is an enum, which the generator writes as `string` because that is its dataType -
    // but the server takes the numeric ordinal too, and nothing in the TypeScript type says so.
    const query = breeze.EntityQuery.from(Role).where("roleType", "in", [0,1,null] as any);
    const qr1 = await em1.executeQuery(query);
    expect(qr1.results.length).toBeGreaterThan(0);
    const ents = em1.getEntities();
    expect(ents.length).toBe(qr1.results.length);
  });


  test("query results include query obj", async () => {
    expect.hasAssertions();
    const em1 = TestFns.newEntityManager();
    const alfredsID = '785efa04-cbf2-4dd7-a7de-083ee17b6ad2';
    const query = EntityQuery.from(Customer)
      .where(TestFns.wellKnownData.keyNames.customer, "==", alfredsID)
      .using(em1);

    const qr1 = await query.execute();
    const customer = qr1.results[0];
    const sameQuery = qr1.query;
    expect(query).toBe(sameQuery);
  });

  test("query initialization error on first query", async function () {
    expect.hasAssertions();
    const em = new EntityManager("foo");
    
    try {
      const x = await em.executeQuery("xxx");
      throw new Error('should not be here');
    } catch (e) {
      expect(e.message.indexOf("foo") >= 0).toBe(true);
    }
  });

  test("queried date property is a DateTime", async () => {
    expect.hasAssertions();
    const em1 = TestFns.newEntityManager();
    // This is what the type of a date should be
    const someDate = new Date();
    expect("object").toBe(typeof someDate);

    const firstOrderQuery = EntityQuery.from(Order)
      .where("orderDate", ">", new Date(1998, 3, 1))
      .take(1);

    const qr1 = await em1.executeQuery(firstOrderQuery);
    const order = qr1.results[0];
    const orderDate = order.orderDate;
    const ents = em1.getEntities();

    expect("object").toBe(typeof orderDate);
    expect(core.isDate(orderDate)).toBe(true);
  });

  test("can run two queries in parallel for fresh EM w/ empty metadataStore", async () => {
    expect.hasAssertions();
    const em1 = TestFns.newEntityManager();
    const query = breeze.EntityQuery.from(Customer);
    let successCount = 0;

    const prom1 = em1.executeQuery(query).then(() => {
      return successCount++;
    });
    const prom2 = em1.executeQuery(query).then(() => {
      return successCount++;
    });

    await Promise.all([prom1, prom2]);
    expect(successCount).toBe(2);
  });

  test("querying server unmapped property", async function() {
    expect.hasAssertions();
    
    const emBase = TestFns.newEntityManager();
    if (emBase.metadataStore.isEmpty()) {
      await emBase.fetchMetadata();
    }
    const store = MetadataStore.importMetadata(emBase.metadataStore.exportMetadata());

    // Deliberately untyped: this test registers its OWN Customer constructor, with unmapped
    // properties the generated class does not have. It shadows the imported Customer on purpose.
    const Customer = function () {
      this.extraString = "fromClient";
      this.extraDouble = 0;
    };

    store.registerEntityTypeCtor("Customer", Customer);

    const em = TestFns.newEntityManager(store);
    // create a fake customer
    const cust = em.createEntity("Customer", { CompanyName: "Acme" },
        EntityState.Unchanged);
    const extraString1 = cust.getProperty("extraString");
    const extraDouble1 = cust.getProperty("extraDouble");
    expect(extraString1).toBe("fromClient");
    expect(extraDouble1).toBe(0);
    const q1 = EntityQuery.from("Customers").take(1);
    
    const qr1 = await em.executeQuery(q1);
    const r1 = qr1.results;
    expect(r1.length).toBe(1);
    const extraString2 = r1[0].extraString;
    const extraDouble2 = r1[0].extraDouble;
    expect(extraString2).toBe("fromServer");
    expect(extraDouble2).toBe(3.14159);

    const em2 = TestFns.newEntityManager(store);
    const q2 = q1.noTracking();
    const qr2 = await em2.executeQuery(q2);
    const r2 = qr2.results;
    expect(r2.length).toBe(1);
    expect(r2[0].extraString).toBe("fromServer");
    expect(r2[0].extraDouble).toBe(3.14159);

  });


  test("getAlfred", async () => {
    expect.hasAssertions();
    const em1 = TestFns.newEntityManager();
    const query = EntityQuery.from(Customer).where("companyName", "startsWith", "Alfreds");
    const qr1 = await em1.executeQuery(query);
    expect(qr1.results.length).toEqual(1);
    const alfred = qr1.results[0];
    const alfredsID = alfred.getProperty(TestFns.wellKnownData.keyNames.customer).toLowerCase();
    expect(alfredsID).toEqual(TestFns.wellKnownData.alfredsID);
  });

  test("getAlfred - POST", async () => {
    expect.hasAssertions();
    const em1 = TestFns.newEntityManager();
    let query = EntityQuery.from(Customer).where("companyName", "startsWith", "Alfreds");
    query = query.usePost();
    const qr1 = await em1.executeQuery(query);
    expect(qr1.results.length).toEqual(1);
    const alfred = qr1.results[0];
    const alfredsID = alfred.getProperty(TestFns.wellKnownData.keyNames.customer).toLowerCase();
    expect(alfredsID).toEqual(TestFns.wellKnownData.alfredsID);
  }, 99000);


  test("insure that query is Not a duration query even without type mapping", async function () {
    expect.hasAssertions();
    const em = TestFns.newEntityManager();
    const q = EntityQuery.from("AltCustomers").where('companyName', '==', 'Papa');

    const data = await em.executeQuery(q);
    expect(data.results.length).toBe(0);
  });

  test("query involving multiple entities on the server", async function () {
    expect.hasAssertions();

    const em = TestFns.newEntityManager();
    const q = EntityQuery.from("QueryInvolvingMultipleEntities");

    const data = await em.executeQuery(q);
    expect(true).toBe(true);
  });
  
  test("merge into deleted entity", async () => {
    expect.hasAssertions();
    const em1 = TestFns.newEntityManager();
    let alfred, alfredsID;
    {
      const query = EntityQuery.from(Customer).where("companyName", "startsWith", "Alfreds");
      const qr1 = await em1.executeQuery(query);
      expect(qr1.results.length).toEqual(1);
      alfred = qr1.results[0];
      alfredsID = alfred.getProperty(TestFns.wellKnownData.keyNames.customer).toLowerCase();
      expect(alfredsID).toEqual(TestFns.wellKnownData.alfredsID);
      alfred.entityAspect.setDeleted();
    }

    const query2 = EntityQuery.from(Customer).where("companyName", "startsWith", "Alfreds");
    const qr2 = await em1.executeQuery(query2);
    // when entity is deleted, Breeze does not return it in qr.results (this is consistent with query locally)
    expect(qr2.results.length).toEqual(0);
    // ...but it does appear in retrievedEntities
    expect(qr2.retrievedEntities.length).toEqual(1);
    expect(qr2.retrievedEntities[0].entityAspect.entityState).toEqual(EntityState.Deleted);
  });

  test("merge into deleted entity - OverwriteChanges", async () => {
    expect.hasAssertions();
    const em1 = TestFns.newEntityManager();
    let alfred, alfredsID;
    {
      const query = EntityQuery.from(Customer).where("companyName", "startsWith", "Alfreds");
      const qr1 = await em1.executeQuery(query);
      expect(qr1.results.length).toEqual(1);
      alfred = qr1.results[0];
      alfredsID = alfred.getProperty(TestFns.wellKnownData.keyNames.customer).toLowerCase();
      expect(alfredsID).toEqual(TestFns.wellKnownData.alfredsID);
      alfred.entityAspect.setDeleted();
    }

    const query2 = EntityQuery.from(Customer).where("companyName", "startsWith", "Alfreds").using(MergeStrategy.OverwriteChanges);
    const qr2 = await em1.executeQuery(query2);
    expect(qr2.results.length).toEqual(1);
    expect(qr2.retrievedEntities.length).toEqual(1);
    const alfred2 = qr2.results[0];
    const alfredsID2 = alfred2.getProperty(TestFns.wellKnownData.keyNames.customer).toLowerCase();
    expect(alfredsID2).toEqual(alfredsID);
    // Not deleted on server, so entity is now unchanged
    expect(alfred2.entityAspect.entityState.isUnchanged()).toBeTrue();
  });

  test("merge into deleted entity - Many-to-Many", async () => {
    expect.hasAssertions();
    const em1 = TestFns.newEntityManager();
    {
      const q1 = EntityQuery.from(Employee).where("employeeID", "eq", 2);
      const qr1 = await em1.executeQuery(q1);
      expect(qr1.results.length).toEqual(1);
    } 
    {
      const q2 = EntityQuery.from(EmployeeTerritory).where("employeeID", "eq", 2).take(3).expand("territory");
      const qr2 = await em1.executeQuery(q2);
      expect(qr2.results.length).toEqual(3);

      qr2.results[0].entityAspect.setDeleted();
    }

    const q3 = EntityQuery.from(EmployeeTerritory).where("employeeID", "eq", 2).take(3).expand("territory.region");
    const qr3 = await em1.executeQuery(q3);

    // Deleted entity does not appear in the results, so length is now 2 instead of 3
    expect(qr3.results.length).toEqual(2);

    // result[0] is first unchanged entity
    const et0 = qr3.results[0];
    expect(et0.entityAspect).toBeTruthy();
    expect(et0.entityAspect.entityState).toEqual(EntityState.Unchanged);
    // result[1] is second unchanged entity
    const et1 = qr3.results[1];
    expect(et1.entityAspect).toBeTruthy();
    expect(et1.entityAspect.entityState).toEqual(EntityState.Unchanged);

    // Deleted entities appear in qr.retrievedEntities but not in qr.results
    const ret0 = qr3.retrievedEntities[0];
    expect(ret0.entityAspect).toBeTruthy();
    expect(ret0.entityAspect.entityState).toEqual(EntityState.Deleted);

  });

  test("merge into deleted entity - Many-to-Many, delete 2nd entity", async () => {
    expect.hasAssertions();
    const em1 = TestFns.newEntityManager();
    {
      const q1 = EntityQuery.from(Employee).where("employeeID", "eq", 2);
      const qr1 = await em1.executeQuery(q1);
      expect(qr1.results.length).toEqual(1);
    } 
    {
      const q2 = EntityQuery.from(EmployeeTerritory).where("employeeID", "eq", 2).take(2).expand(["territory.region"]);
      const qr2 = await em1.executeQuery(q2);
      expect(qr2.results.length).toEqual(2);

      // delete the 2nd entity
      qr2.results[1].entityAspect.setDeleted();
    }

    const q3 = EntityQuery.from(EmployeeTerritory).where("employeeID", "eq", 2).take(2).expand(["territory.region"]);
    const qr3 = await em1.executeQuery(q3);

    // Deleted entity does not appear in the results, so length is now 1 instead of 2
    expect(qr3.results.length).toEqual(1);

    // result[0] is first unchanged entity
    const et0 = qr3.results[0];
    expect(et0.entityAspect).toBeTruthy();
    expect(et0.entityAspect.entityState).toEqual(EntityState.Unchanged);

    // Deleted entities appear in qr.retrievedEntities but not in qr.results
    const ret0 = qr3.retrievedEntities[qr3.retrievedEntities.length - 1];  // brittle; depends on order of processing from the server
    expect(ret0.entityAspect).toBeTruthy();
    expect(ret0.entityAspect.entityState).toEqual(EntityState.Deleted);

  });

  // test for https://github.com/Breeze/breeze-client/issues/87
  test("self-referencing entity", async () => {
    expect.hasAssertions();
    let empId;
    {
      // Create the employee rather than look for one outside the pristine ids (1-10): the
      // only such employee used to be one bugs.spec.ts inserted earlier in the run.
      const em1 = TestFns.newEntityManager();
      const emp1 = em1.createEntity(Employee, {
        lastName: "Doe",
        firstName: "Jane",
        title: "Self-reporting",
        hireDate: new Date(1974, 1, 1),
      }) as any;
      await em1.saveChanges();
      empId = emp1.employeeID;
      emp1.reportsToEmployeeID = empId;
      const sr = await em1.saveChanges();
      expect(sr.entities.length).toEqual(1);
    }
    {
      const em2 = TestFns.newEntityManager();
      const q2 = EntityQuery.from("EmployeesNoTracking").where("employeeID", "eq", empId).expand("manager");
      const qr2 = await em2.executeQuery(q2);
      expect(qr2.results.length).toEqual(1);
      const emp2 = qr2.results[0];
      expect(emp2.entityAspect.entityState).toEqual(EntityState.Unchanged);
      const relId = emp2.reportsToEmployeeID;
      expect(relId).toEqual(empId);
      const mgr = emp2.manager;
      expect(mgr).toEqual(emp2);
    }

  });


  // executeCount had no test at all - it is take(0) + inlineCount under the covers, so it needs
  // nothing of the server that inlineCount does not already provide.
  test("executeCount returns the number of matches, ignoring take", async () => {
    const em = TestFns.newEntityManager();
    const q = EntityQuery.from(Customer).where("companyName", "startsWith", "C");

    const count = await q.using(em).executeCount();
    expect(count).toBeGreaterThan(0);

    // the same query, fetched: as many rows as executeCount promised
    const qr = await q.using(em).execute();
    expect(qr.results.length).toBe(count);

    // and take() does not change the count
    expect(await q.take(1).using(em).executeCount()).toBe(count);
  });

  test("executeCount needs a manager", async () => {
    await expect(EntityQuery.from(Customer).executeCount()).rejects.toThrow(/EntityManager/);
  });
});